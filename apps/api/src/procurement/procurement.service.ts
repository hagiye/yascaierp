import { BadRequestException,ConflictException,ForbiddenException,Inject,Injectable,NotFoundException } from '@nestjs/common';
import { purchaseDetailSchema,purchaseListSchema,procurementOptionsSchema,type PurchaseInput,type BudgetDecision,type AuthorizePurchase,type AcknowledgePurchase,type GoodsReceiptInput,type SessionUser,type Role,type TenantScope } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { orderRequest,type OrderTx } from '../orders/transaction.js';
import { OrderNotifications } from '../orders/notifications.js';
import { MaterialsService } from '../materials/materials.service.js';
import { D,zero } from '../materials/calculation.js';
import { incomingPassed } from '../materials/incoming.js';
import { named,money,approvedIncoming } from './common.js';
@Injectable()
export class ProcurementService {
 constructor(@Inject(DatabaseService) private readonly db:DatabaseService,@Inject(OrderNotifications) private readonly events:OrderNotifications,@Inject(MaterialsService) private readonly materials:MaterialsService){}
 private async evidence(tx:OrderTx,id:string,actor:SessionUser,input:{idempotencyKey:string;reason:string},hash:string,action:string,roles:Role[],prior:object,current:object){
  await tx.auditEntry.create({data:{actorId:actor.id,action,entityType:'PurchaseRequest',entityId:id,priorState:prior,currentState:current,reason:input.reason}});
  await this.events.publishWorkflow(tx,{id,entityType:'PurchaseRequest',actorId:actor.id,key:input.idempotencyKey,requestHash:hash,action,reason:input.reason,roles,link:'/procurement/requests/'+id});
 }
 async supplier(input:{idempotencyKey:string;reason:string;code:string;name:string},actor:SessionUser){
  const id=await orderRequest(this.db.client,input.idempotencyKey,actor,'SUPPLIER_CREATED',input,async(tx,hash)=>{
   const s=await tx.supplier.create({data:{code:input.code,name:input.name}});await tx.auditEntry.create({data:{actorId:actor.id,action:'SUPPLIER_CREATED',entityType:'Supplier',entityId:s.id,currentState:{code:s.code,name:s.name},reason:input.reason}});await tx.outboxEvent.create({data:{actorId:actor.id,eventType:'SUPPLIER_CREATED',entityType:'Supplier',entityId:s.id,deduplicationKey:'orders:'+input.idempotencyKey,payload:{requestHash:hash}}});return s.id;
  });return named(await this.db.client.supplier.findUniqueOrThrow({where:{id}}));
 }
 private async committed(tx:OrderTx,lineId:string){
  const lines=await tx.purchaseRequestLine.findMany({where:{materialRequestLineId:lineId,request:{workflowManaged:true,status:{notIn:['REJECTED','CANCELLED']}}},include:{goodsReceiptLine_purchaseLine:{include:{rawMaterialLot_receiptLine:true}}}});let total=zero();
  for(const line of lines){let released=zero();for(const r of line.goodsReceiptLine_purchaseLine)for(const lot of r.rawMaterialLot_receiptLine)if(await incomingPassed(tx,lot.id))released=released.plus((lot.acceptedQuantity??lot.receivedQuantity).toFixed());total=total.plus(D.max(0,new D(line.quantity.toFixed()).minus(released)));}return total;
 }
 async options(scope:TenantScope){return this.db.client.$transaction(async tx=>{
  const overview=await this.materials.overview(scope,tx);const needs=[];
  for(const shortage of overview.shortages){const line=await tx.materialRequestLine.findUniqueOrThrow({where:{id:shortage.lineId},include:{material:true,unit:true}});const committed=await this.committed(tx,line.id);needs.push({lineId:line.id,requestId:line.requestId,orderReference:shortage.orderReference,material:named(line.material),unit:named(line.unit),shortage:shortage.quantity,uncommitted:D.max(0,new D(shortage.quantity).minus(committed)).toFixed(),needAt:line.needAt.toISOString()});}
  return procurementOptionsSchema.parse({suppliers:(await tx.supplier.findMany({where:{active:true},orderBy:{code:'asc'}})).map(named),needs});
 },{isolationLevel:'RepeatableRead',timeout:15000});
 }
 async create(input:PurchaseInput,actor:SessionUser,scope:TenantScope){
  const id=await orderRequest(this.db.client,input.idempotencyKey,actor,'PURCHASE_REQUESTED',input,async(tx,hash)=>{
   // Global procurement planning lock serializes multi-material shortage commitments.
   await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('procurement-planning',0))::text AS locked`;
   const supplier=await tx.supplier.findUnique({where:{id:input.supplierId}});if(!supplier?.active)throw new BadRequestException('Choose an active supplier');
   const overview=await this.materials.overview(scope,tx);
   const data=[];
   for(const l of input.lines){
    const line=await tx.materialRequestLine.findUnique({where:{id:l.materialRequestLineId},include:{material:true,request:{include:{order:true}},stockReservation_requestLine:true,purchaseRequestLine_materialRequestLine:{include:{request:true}}}});
    if(!line||!line.request.sourceItemId||!line.request.bomSnapshot||!line.material.active||line.material.demoOnly||line.unitId!==line.material.unitId||!['ACCEPTED','IN_PRODUCTION','PARTIALLY_SHIPPED'].includes(line.request.order.status)||line.request.status!=='SUBMITTED')throw new ConflictException('Purchase requests must link accepted, frozen material demand');
    const shortage=overview.shortages.find(s=>s.lineId===line.id)?.quantity??'0';
    const remaining=D.max(0,new D(shortage).minus(await this.committed(tx,line.id)));
    if(new D(l.quantity).gt(remaining))throw new ConflictException('Quantity exceeds uncovered demand after existing purchase commitments');
    if(Date.parse(l.needAt)<Date.now()||Date.parse(l.needAt)>line.needAt.getTime())throw new BadRequestException('Need date must be future and no later than the linked demand deadline');
    if(new D(l.estimatedLandedCost).lt(new D(l.quantity).mul(l.estimatedUnitCost)))throw new BadRequestException('Total landed line budget must cover quantity times unit price');
    money(new D(l.estimatedLandedCost));data.push({materialRequestLineId:line.id,materialId:line.materialId,unitId:line.unitId,lineNumber:data.length+1,quantity:l.quantity,needAt:new Date(l.needAt),estimatedUnitCost:l.estimatedUnitCost,estimatedLandedCost:l.estimatedLandedCost});
   }
   money(data.reduce((n,l)=>n.plus(l.estimatedLandedCost),zero()));
   const p=await tx.purchaseRequest.create({data:{workflowManaged:true,status:'SUBMITTED',reference:'PR-'+input.idempotencyKey,idempotencyKey:input.idempotencyKey,supplierId:input.supplierId,createdById:actor.id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!,currency:input.currency,...input.leadTimes,purchaseRequestLine_request:{create:data}}});
   await this.evidence(tx,p.id,actor,input,hash,'PURCHASE_REQUESTED',['FINANCE'],{}, {status:p.status});return p.id;
  });return this.detail(id,actor,scope);
 }
 private async lock(tx:OrderTx,id:string,scope:TenantScope){await tx.$queryRaw`SELECT id FROM "PurchaseRequest" WHERE id=${id}::uuid AND "companyId"=${scope.companyId}::uuid AND "branchId"=${scope.branchId!}::uuid AND "departmentId"=${scope.departmentId!}::uuid FOR UPDATE`;const p=await tx.purchaseRequest.findFirst({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{purchaseRequestLine_request:{include:{goodsReceiptLine_purchaseLine:true}},budgetApproval_request:true}});if(!p?.workflowManaged)throw new NotFoundException('Managed purchase request not found');return p;}
 async decide(id:string,input:BudgetDecision,actor:SessionUser,scope:TenantScope){
  await orderRequest(this.db.client,input.idempotencyKey,actor,'BUDGET_'+input.decision,{id,...input},async(tx,hash)=>{
   const p=await this.lock(tx,id,scope);if(p.createdById===actor.id)throw new ForbiddenException('Finance must independently review another actor’s request');if(p.status!=='SUBMITTED'||p.budgetApproval_request.length)throw new ConflictException('Budget already decided');
   const total=money(p.purchaseRequestLine_request.reduce((n,l)=>n.plus(l.estimatedLandedCost.toFixed()),zero()));
   await tx.budgetApproval.create({data:{requestId:id,reviewerId:actor.id,attempt:1,decision:input.decision,amount:total,currency:p.currency,reason:input.reason,idempotencyKey:input.idempotencyKey}});
   await tx.purchaseRequest.update({where:{id},data:{status:input.decision,version:{increment:1}}});await this.evidence(tx,id,actor,input,hash,'BUDGET_'+input.decision,['PROCUREMENT'],{status:p.status},{status:input.decision,amount:total,currency:p.currency});return id;
  });return this.detail(id,actor,scope);
 }
 async authorize(id:string,input:AuthorizePurchase,actor:SessionUser,scope:TenantScope){
  await orderRequest(this.db.client,input.idempotencyKey,actor,'PURCHASE_AUTHORIZED',{id,...input},async(tx,hash)=>{
   const p=await this.lock(tx,id,scope);if(p.status!=='APPROVED'||p.purchaseReference||!p.budgetApproval_request.some(b=>b.decision==='APPROVED'))throw new ConflictException('A pending or rejected budget cannot authorize a purchase');
   await tx.purchaseRequest.update({where:{id},data:{purchaseReference:input.purchaseReference,version:{increment:1}}});await this.evidence(tx,id,actor,input,hash,'PURCHASE_AUTHORIZED',['STORE'],{purchaseReference:null},{purchaseReference:input.purchaseReference});return id;
  });return this.detail(id,actor,scope);
 }
 async acknowledge(id:string,input:AcknowledgePurchase,actor:SessionUser,scope:TenantScope){
  await orderRequest(this.db.client,input.idempotencyKey,actor,'PURCHASE_ACKNOWLEDGED',{id,...input},async(tx,hash)=>{
   const p=await this.lock(tx,id,scope);
   if(p.status==='REJECTED'||p.status==='CANCELLED'||!p.purchaseReference||!p.budgetApproval_request.some(b=>b.decision==='APPROVED'))throw new ConflictException('A Finance-approved formal purchase reference is required');
   if(p.acknowledgementReference)throw new ConflictException('Supplier acknowledgement is already recorded');
   await tx.purchaseRequest.update({where:{id},data:{acknowledgementReference:input.acknowledgementReference,acknowledgementReason:input.reason,acknowledgedAt:new Date(),acknowledgedById:actor.id,version:{increment:1}}});
   await this.evidence(tx,id,actor,input,hash,'PURCHASE_ACKNOWLEDGED',['STORE','PROCUREMENT','FINANCE'],{acknowledgementReference:null},{acknowledgementReference:input.acknowledgementReference});
   return id;
  });return this.detail(id,actor,scope);
 }
 async receive(id:string,input:GoodsReceiptInput,actor:SessionUser,scope:TenantScope){
  await orderRequest(this.db.client,input.idempotencyKey,actor,'GOODS_RECEIVED',{id,...input},async(tx,hash)=>{
   const p=await this.lock(tx,id,scope);if(!['APPROVED','PARTIALLY_RECEIVED'].includes(p.status)||!p.purchaseReference||!p.budgetApproval_request.some(b=>b.decision==='APPROVED'))throw new ConflictException('Receipt requires a Finance-approved recorded purchase reference');
   const line=p.purchaseRequestLine_request.find(l=>l.id===input.purchaseLineId);if(!line)throw new BadRequestException('Purchase line does not belong to this request');
   const material=await tx.rawMaterial.findUniqueOrThrow({where:{id:line.materialId}});if(!material.active||material.demoOnly||material.unitId!==line.unitId)throw new ConflictException('Receipt requires active non-demo material in its stock unit');
   if(Date.parse(input.receivedAt)>Date.now())throw new BadRequestException('Actual receipt cannot be in the future');
   const received=line.goodsReceiptLine_purchaseLine.reduce((n,r)=>n.plus(r.quantity.toFixed()),zero());if(received.plus(input.quantity).gt(line.quantity.toFixed()))throw new ConflictException('Receipt exceeds remaining purchased quantity');
   const spec=await approvedIncoming(tx,input.incomingSpecificationId,line.materialId);
   const receipt=await tx.goodsReceipt.create({data:{reference:'GR-'+input.idempotencyKey,idempotencyKey:input.idempotencyKey,receivedAt:new Date(input.receivedAt),receivedById:actor.id,goodsReceiptLine_receipt:{create:{purchaseLineId:line.id,lineNumber:1,unitId:line.unitId,quantity:input.quantity}}},include:{goodsReceiptLine_receipt:true}});
   const lot=await tx.rawMaterialLot.create({data:{reference:input.lotReference,receiptLineId:receipt.goodsReceiptLine_receipt[0]!.id,materialId:line.materialId,unitId:line.unitId,receivedQuantity:input.quantity,onHandQuantity:input.quantity,status:'QUARANTINED',incomingSpecificationId:spec.id,incomingWorkflowVersion:1,acceptedQuantity:'0',rejectedQuantity:'0',companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!,inspectionTasks:{create:[{kind:'PHYSICAL',location:input.inspectionLocation},{kind:'LABORATORY'}]}}});
   for(const c of spec.qCCheckDefinition_specification)await tx.frozenQCCheck.create({data:{scope:'INCOMING',rawLotId:lot.id,sourceCheckId:c.id,specificationVersion:spec.version,code:c.code,methodReference:c.methodReference,kind:c.kind,mandatory:c.mandatory,lowerLimit:c.lowerLimit,upperLimit:c.upperLimit,expectedValue:c.expectedValue,sampleRule:c.sampleRule,requiredRole:c.requiredRole,unitId:c.unitId}});
   await tx.rawStockMovement.create({data:{reference:'RCV-'+input.idempotencyKey,idempotencyKey:input.idempotencyKey,kind:'RECEIPT',lotId:lot.id,actorId:actor.id,quantityDelta:input.quantity,reason:input.reason}});
   const complete=p.purchaseRequestLine_request.every(l=>l.goodsReceiptLine_purchaseLine.reduce((n,r)=>n.plus(r.quantity.toFixed()),zero()).plus(l.id===line.id?input.quantity:'0').eq(l.quantity.toFixed()));
   await tx.purchaseRequest.update({where:{id},data:{status:complete?'RECEIVED':'PARTIALLY_RECEIVED',version:{increment:1}}});await this.evidence(tx,id,actor,input,hash,'GOODS_RECEIVED',['QC_TECHNICIAN','PROCUREMENT'],{status:p.status},{status:complete?'RECEIVED':'PARTIALLY_RECEIVED',receiptId:receipt.id,lotId:lot.id,quantity:input.quantity});return id;
  });return this.detail(id,actor,scope);
 }
 async list(status: string|undefined,scope:TenantScope){const rows=await this.db.client.purchaseRequest.findMany({where:{workflowManaged:true,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!,...(status?{status:status as 'SUBMITTED'}:{})},include:{supplier:true},orderBy:{createdAt:'desc'}});return purchaseListSchema.parse(rows.map(p=>({id:p.id,reference:p.reference,status:p.status,supplier:p.supplier.name,purchaseReference:p.purchaseReference})));}
 async detail(id:string,actor:SessionUser,scope:TenantScope){
  const p=await this.db.client.purchaseRequest.findFirst({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{supplier:true,createdBy:true,acknowledgedBy:true,purchaseRequestLine_request:{include:{material:true,unit:true,goodsReceiptLine_purchaseLine:{include:{receipt:true,rawMaterialLot_receiptLine:true}}},orderBy:{lineNumber:'asc'}},budgetApproval_request:{include:{reviewer:true},orderBy:{createdAt:'asc'}}}});if(!p?.workflowManaged)throw new NotFoundException('Purchase request not found');
  const financial=actor.permissions.includes('finance.read')||actor.permissions.includes('procurement.request');const days=p.supplierLeadDays+p.shippingDays+p.customsDays+p.inspectionDays;
  return purchaseDetailSchema.parse({id:p.id,reference:p.reference,status:p.status,version:p.version,supplier:named(p.supplier),createdBy:{id:p.createdBy.id,name:p.createdBy.displayName},purchaseReference:p.purchaseReference,acknowledgement:p.acknowledgementReference&&p.acknowledgedAt&&p.acknowledgedBy?{reference:p.acknowledgementReference,reason:p.acknowledgementReason,acknowledgedAt:p.acknowledgedAt.toISOString(),acknowledgedBy:p.acknowledgedBy.displayName}:null,leadTimes:{supplierLeadDays:p.supplierLeadDays,shippingDays:p.shippingDays,customsDays:p.customsDays,inspectionDays:p.inspectionDays},lines:p.purchaseRequestLine_request.map(l=>({id:l.id,materialRequestLineId:l.materialRequestLineId,material:named(l.material),unit:named(l.unit),quantity:l.quantity.toFixed(),received:l.goodsReceiptLine_purchaseLine.reduce((n,r)=>n.plus(r.quantity.toFixed()),zero()).toFixed(),needAt:l.needAt.toISOString(),latestOrderAt:new Date(l.needAt.getTime()-days*86400000).toISOString(),late:!p.purchaseReference&&l.needAt.getTime()-days*86400000<Date.now()})),financial:financial?{currency:p.currency,total:money(p.purchaseRequestLine_request.reduce((n,l)=>n.plus(l.estimatedLandedCost.toFixed()),zero())),lines:p.purchaseRequestLine_request.map(l=>({lineId:l.id,estimatedUnitCost:l.estimatedUnitCost.toFixed(),estimatedLandedCost:l.estimatedLandedCost.toFixed()}))}:null,approvals:p.budgetApproval_request.map(a=>({id:a.id,decision:a.decision,reviewer:a.reviewer.displayName,reason:financial?a.reason:'Finance decision recorded',createdAt:a.createdAt.toISOString()})),receipts:p.purchaseRequestLine_request.flatMap(l=>l.goodsReceiptLine_purchaseLine.map(r=>({id:r.receipt.id,reference:r.receipt.reference,quantity:r.quantity.toFixed(),receivedAt:r.receipt.receivedAt.toISOString(),lots:r.rawMaterialLot_receiptLine.map(lot=>({id:lot.id,reference:lot.reference,status:lot.status,quantity:lot.receivedQuantity.toFixed()}))})))});
 }
}
