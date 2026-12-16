import { incomingUsableOnHand } from './incoming-balance.js';
import { ConflictException,Inject,Injectable,NotFoundException } from '@nestjs/common';
import { materialRequestViewSchema,materialsOverviewSchema,materialOptionsSchema,type MaterialRequestInput,type AllocationInput,type ReservationInput,type MaterialIssueInput,type SessionUser,type Availability,type TenantScope } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { orderRequest,type OrderTx } from '../orders/transaction.js';
import { OrderNotifications } from '../orders/notifications.js';
import { assertProductionEligible } from '../catalog/eligibility.js';
import { demand,D,zero } from './calculation.js';
import { incomingPassed } from './incoming.js';
const named=(x:{id:string;code:string;name:string})=>({id:x.id,code:x.code,name:x.name});
const json=(x:unknown)=>JSON.parse(JSON.stringify(x)) as Prisma.InputJsonValue;
@Injectable()
export class MaterialsService {
 constructor(@Inject(DatabaseService) private readonly db:DatabaseService,@Inject(OrderNotifications) private readonly events:OrderNotifications){}
 private async evidence(tx:OrderTx,id:string,actor:SessionUser,input:{idempotencyKey:string;reason:string},hash:string,action:string,prior:Prisma.InputJsonValue,current:Prisma.InputJsonValue,scope:TenantScope){
  await tx.auditEntry.create({data:{actorId:actor.id,action,entityType:'MaterialRequest',entityId:id,reason:input.reason,priorState:prior,currentState:current}});
  await this.events.publishMaterial(tx,{id,actorId:actor.id,key:input.idempotencyKey,requestHash:hash,action,reason:input.reason});
  const overview=await this.overview(scope,tx);
  for(const shortage of overview.shortages.filter(s=>s.requestId===id))await this.events.alert(tx,'MATERIAL_SHORTAGE',id,'MaterialRequest','/materials/requests/'+id,`${shortage.material}: ${shortage.quantity} ${shortage.unit} short for ${shortage.orderReference}`,shortage.lineId+':'+shortage.quantity);
 }
 private async conversion(tx:OrderTx,from:string,to:string){
  if(from===to)return {factor:'1',conversionId:null};
  const units=await tx.unit.findMany({where:{id:{in:[from,to]}}});if(units.length!==2||units[0]!.dimension!==units[1]!.dimension)throw new ConflictException('Incompatible unit dimensions');
  const direct=await tx.unitConversion.findUnique({where:{fromUnitId_toUnitId:{fromUnitId:from,toUnitId:to}}});
  if(!direct)throw new ConflictException('An explicit unit conversion is required');
  return {factor:direct.factor.toFixed(),conversionId:direct.id};
 }
 async create(input:MaterialRequestInput,actor:SessionUser,scope:TenantScope){
  const id=await orderRequest(this.db.client,input.idempotencyKey,actor,'MATERIAL_DEMAND',input,async(tx,hash)=>{
   await tx.$queryRaw`SELECT id FROM "OrderItem" WHERE id=${input.orderItemId}::uuid FOR UPDATE`;
   const item=await tx.orderItem.findFirst({where:{id:input.orderItemId,order:{companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!}},include:{order:true,product:true}});
   if(!item||!['ACCEPTED','IN_PRODUCTION','PARTIALLY_SHIPPED'].includes(item.order.status)||!item.product.active)throw new ConflictException('Material demand requires an accepted order and active product');
   if(await tx.materialRequest.findUnique({where:{sourceItemId:item.id}}))throw new ConflictException('This order item already has frozen material demand');
   const bom=await tx.bomRevision.findUnique({where:{id:input.bomId},include:{bomLine_bom:{include:{material:true},orderBy:{lineNumber:'asc'}}}});
   if(!bom||bom.productId!==item.productId||bom.status!=='APPROVED'||bom.demoOnly||!bom.approvedAt||!bom.qaApprovedById||!bom.productionApprovedById||bom.qaApprovedById===bom.productionApprovedById||!bom.bomLine_bom.length||bom.bomLine_bom.some(l=>!l.material.active||l.material.demoOnly))throw new ConflictException('Choose a complete approved non-demo BOM for this product');
   const outputConversion=await this.conversion(tx,item.unitId,bom.unitId);
   const rows=[];const totals=new Map<string,{materialId:string;unitId:string;quantity:InstanceType<typeof D>}>();
   for(const line of bom.bomLine_bom){const c=await this.conversion(tx,line.unitId,line.material.unitId);const q=demand(item.quantity.toFixed(),outputConversion.factor,bom.baseQuantity.toFixed(),bom.yieldFactor.toFixed(),line.quantity.toFixed(),c.factor);const previous=totals.get(line.materialId);totals.set(line.materialId,{materialId:line.materialId,unitId:line.material.unitId,quantity:(previous?.quantity??zero()).plus(q)});rows.push({sourceLineId:line.id,materialId:line.materialId,sourceQuantity:line.quantity.toFixed(),sourceUnitId:line.unitId,stockUnitId:line.material.unitId,conversion:c,quantity:q});}
   const snapshot={bomId:bom.id,revision:bom.revision,baseQuantity:bom.baseQuantity.toFixed(),yieldFactor:bom.yieldFactor.toFixed(),orderItemId:item.id,outputQuantity:item.quantity.toFixed(),outputUnitId:item.unitId,outputConversion,rounding:'CEILING_6_DECIMAL_PLACES',lines:rows};
   const request=await tx.materialRequest.create({data:{reference:'MR-'+input.idempotencyKey,orderId:item.orderId,sourceItemId:item.id,createdById:actor.id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!,status:'SUBMITTED',bomSnapshot:snapshot,materialRequestLine_request:{create:[...totals.values()].map((t,i)=>({lineNumber:i+1,orderItemId:item.id,bomId:bom.id,materialId:t.materialId,unitId:t.unitId,quantity:t.quantity.toFixed(),needAt:item.order.deliveryDueAt}))}}});
   await this.evidence(tx,request.id,actor,input,hash,'MATERIAL_DEMAND',{},snapshot,scope);return request.id;
  });return this.detail(id,scope);
 }
 async prepare(id:string,input:AllocationInput,actor:SessionUser,scope:TenantScope){
  await orderRequest(this.db.client,input.idempotencyKey,actor,'MATERIAL_ALLOCATION',{id,...input},async(tx,hash)=>{
   await tx.$queryRaw`SELECT id FROM "MaterialRequest" WHERE id=${id}::uuid FOR UPDATE`;
   const request=await tx.materialRequest.findFirst({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{sourceItem:{include:{order:true}},materialRequestLine_request:true}});
   if(!request?.sourceItem||!['ACCEPTED','IN_PRODUCTION','PARTIALLY_SHIPPED'].includes(request.sourceItem.order.status)||!request.bomSnapshot||request.batchId)throw new ConflictException('Demand must be accepted, frozen and not already allocated');
   const item=request.sourceItem;const bomId=request.materialRequestLine_request[0]!.bomId;
   if(await tx.productionBatch.count({where:{orderItemId:item.id}}))throw new ConflictException('An allocation batch already exists for this item');
   await assertProductionEligible(tx,{productId:item.productId,bomId,templateId:input.templateId,finalSpecificationId:input.finalSpecificationId});
   const template=await tx.productionTemplateVersion.findUniqueOrThrow({where:{id:input.templateId},include:{stageDefinition_template:{include:{qcSpecification:{include:{qCCheckDefinition_specification:true}}},orderBy:{sequence:'asc'}}}});
   const final=await tx.qCSpecification.findUniqueOrThrow({where:{id:input.finalSpecificationId},include:{qCCheckDefinition_specification:true}});
   const batch=await tx.productionBatch.create({data:{reference:'ALLOC-'+input.idempotencyKey,idempotencyKey:input.idempotencyKey,status:'PLANNED',plannedQuantity:item.quantity,orderItemId:item.id,unitId:item.unitId,bomId,templateId:template.id,createdById:actor.id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!,bomSnapshot:request.bomSnapshot,templateSnapshot:json({template,finalSpecification:final})}});
   await tx.materialRequest.update({where:{id},data:{batchId:batch.id}});
   await this.evidence(tx,id,actor,input,hash,'MATERIAL_ALLOCATION',{}, {batchId:batch.id,status:'PLANNED'},scope);return id;
  });return this.detail(id,scope);
 }
 async reserve(id:string,input:ReservationInput,actor:SessionUser,scope:TenantScope){
  await orderRequest(this.db.client,input.idempotencyKey,actor,'MATERIAL_RESERVED',{id,...input},async(tx,hash)=>{
   await tx.$queryRaw`SELECT id FROM "MaterialRequest" WHERE id=${id}::uuid FOR UPDATE`;
   const request=await tx.materialRequest.findFirst({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{batch:true,order:true}});
   if(!request?.batch||request.batch.status!=='PLANNED'||!['ACCEPTED','IN_PRODUCTION','PARTIALLY_SHIPPED'].includes(request.order.status)||request.status!=='SUBMITTED')throw new ConflictException('Prepare an allocation batch for accepted demand first');
   const line=await tx.materialRequestLine.findFirst({where:{id:input.lineId,requestId:id}});if(!line)throw new NotFoundException('Demand line not found');
   await tx.$queryRaw`SELECT id FROM "RawMaterialLot" WHERE id=${input.lotId}::uuid FOR UPDATE`;
   const lot=await tx.rawMaterialLot.findFirst({where:{id:input.lotId,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!}});
   if(!lot||lot.materialId!==line.materialId||lot.unitId!==line.unitId||!await incomingPassed(tx,lot.id))throw new ConflictException('Only matching incoming-QC-passed stock lots are usable');
   const committed=await tx.stockReservation.aggregate({where:{requestLineId:line.id,status:{in:['ACTIVE','ISSUED']}},_sum:{quantity:true}});
   const quantity=new D(input.quantity);
   if(quantity.gt(new D(line.quantity.toFixed()).minus(committed._sum.quantity?.toFixed()??'0'))||quantity.gt(incomingUsableOnHand(lot).minus(lot.reservedQuantity.toFixed())))throw new ConflictException('Insufficient available stock or demand already allocated');
   const reservation=await tx.stockReservation.create({data:{reference:'RES-'+input.idempotencyKey,idempotencyKey:input.idempotencyKey,lotId:lot.id,requestLineId:line.id,batchId:request.batch.id,quantity:input.quantity,createdById:actor.id}});
   await tx.rawMaterialLot.update({where:{id:lot.id},data:{reservedQuantity:{increment:input.quantity},version:{increment:1}}});
   await this.evidence(tx,id,actor,input,hash,'MATERIAL_RESERVED',{lotReserved:lot.reservedQuantity.toFixed()},{reservationId:reservation.id,batchId:request.batch.id,lotId:lot.id,quantity:input.quantity},scope);return id;
  });return this.detail(id,scope);
 }
 async issue(reservationId:string,input:MaterialIssueInput,actor:SessionUser,scope:TenantScope){
  const id=await orderRequest(this.db.client,input.idempotencyKey,actor,'MATERIAL_ISSUED',{reservationId,...input},async(tx,hash)=>{
   const first=await tx.stockReservation.findFirst({where:{id:reservationId,lot:{companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},batch:{companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!}},include:{requestLine:true}});if(!first)throw new NotFoundException('Reservation not found');
   const id=first.requestLine.requestId;
   await tx.$queryRaw`SELECT id FROM "MaterialRequest" WHERE id=${id}::uuid FOR UPDATE`;
   await tx.$queryRaw`SELECT id FROM "RawMaterialLot" WHERE id=${first.lotId}::uuid FOR UPDATE`;
   const r=await tx.stockReservation.findUniqueOrThrow({where:{id:reservationId},include:{batch:true,lot:true,requestLine:{include:{request:{include:{order:true}}}}}});
   if(r.status!=='ACTIVE'||r.batch.status!=='PLANNED'||!['ACCEPTED','IN_PRODUCTION','PARTIALLY_SHIPPED'].includes(r.requestLine.request.order.status)||!await incomingPassed(tx,r.lotId))throw new ConflictException('Reservation is already issued or its stock/batch is blocked');
   if(r.lot.reservedQuantity.lt(r.quantity)||incomingUsableOnHand(r.lot).lt(r.quantity))throw new ConflictException('Stock balance changed');
   await tx.rawMaterialLot.update({where:{id:r.lotId},data:{onHandQuantity:{decrement:r.quantity},reservedQuantity:{decrement:r.quantity},version:{increment:1}}});
   await tx.stockReservation.update({where:{id:r.id},data:{status:'ISSUED',version:{increment:1}}});
   const movement=await tx.rawStockMovement.create({data:{reference:'ISS-'+input.idempotencyKey,idempotencyKey:input.idempotencyKey,kind:'ISSUE',quantityDelta:r.quantity.negated(),reason:input.reason,lotId:r.lotId,batchId:r.batchId,reservationId:r.id,actorId:actor.id}});
   await this.evidence(tx,id,actor,input,hash,'MATERIAL_ISSUED',{status:'ACTIVE'},{status:'ISSUED',reservationId:r.id,movementId:movement.id,quantity:r.quantity.toFixed(),batchId:r.batchId},scope);return id;
  });return this.detail(id,scope);
 }
 private async availability(tx:OrderTx,materialId:string,scope:TenantScope):Promise<Availability>{
  const material=await tx.rawMaterial.findUniqueOrThrow({where:{id:materialId},include:{unit:true}});
  const lots=await tx.rawMaterialLot.findMany({where:{materialId,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{unit:true},orderBy:{reference:'asc'}});
  let onHand=zero(),released=zero(),reserved=zero();const views=[];
  for(const lot of lots){const qcPassed=await incomingPassed(tx,lot.id);if(lot.unitId===material.unitId)onHand=onHand.plus(lot.onHandQuantity.toFixed());if(qcPassed){released=released.plus(incomingUsableOnHand(lot));reserved=reserved.plus(lot.reservedQuantity.toFixed());}views.push({id:lot.id,reference:lot.reference,status:lot.status,onHand:lot.onHandQuantity.toFixed(),reserved:lot.reservedQuantity.toFixed(),available:qcPassed?incomingUsableOnHand(lot).minus(lot.reservedQuantity).toFixed():'0',qcPassed,unit:named(lot.unit)});}
  return {material:named(material),unit:named(material.unit),onHand:onHand.toFixed(),released:released.toFixed(),reserved:reserved.toFixed(),available:released.minus(reserved).toFixed(),lots:views};
 }
 private async view(tx:OrderTx,id:string,scope:TenantScope){
  const r=await tx.materialRequest.findFirst({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{order:true,sourceItem:{include:{product:true}},batch:true,materialRequestLine_request:{include:{material:true,unit:true,bom:true,stockReservation_requestLine:{include:{lot:true}}},orderBy:{lineNumber:'asc'}}}});if(!r)throw new NotFoundException('Material request not found');
  const lines=[];const reservations=[];
  for(const l of r.materialRequestLine_request){const a=await this.availability(tx,l.materialId,scope);let reserved=zero(),blockedReserved=zero(),issued=zero();for(const s of l.stockReservation_requestLine){if(s.status==='ACTIVE'){reserved=reserved.plus(s.quantity.toFixed());if(!a.lots.find(l=>l.id===s.lotId)?.qcPassed)blockedReserved=blockedReserved.plus(s.quantity.toFixed());}if(s.status==='ISSUED')issued=issued.plus(s.quantity.toFixed());reservations.push({id:s.id,reference:s.reference,lineId:l.id,lotId:s.lotId,lotReference:s.lot.reference,batchId:s.batchId,quantity:s.quantity.toFixed(),status:s.status});}const shortage=D.max(0,new D(l.quantity.toFixed()).minus(reserved).plus(blockedReserved).minus(issued).minus(a.available));lines.push({id:l.id,material:named(l.material),unit:named(l.unit),quantity:l.quantity.toFixed(),needAt:l.needAt.toISOString(),bomId:l.bomId,bomRevision:l.bom.revision,reserved:reserved.toFixed(),blockedReserved:blockedReserved.toFixed(),issued:issued.toFixed(),shortage:shortage.toFixed(),availability:a});}
  const movements=await tx.rawStockMovement.findMany({where:{reservation:{requestLine:{requestId:id}}},include:{lot:true,actor:true},orderBy:{createdAt:'asc'}});
  return materialRequestViewSchema.parse({id:r.id,reference:r.reference,orderId:r.orderId,orderReference:r.order.reference,orderItemId:r.sourceItemId,product:r.sourceItem?.product.name??'Legacy demand',batch:r.batch?{id:r.batch.id,reference:r.batch.reference,status:r.batch.status}:null,bomSnapshot:r.bomSnapshot,lines,reservations,movements:movements.map(m=>({id:m.id,reference:m.reference,lotReference:m.lot.reference,batchId:m.batchId,reservationId:m.reservationId,quantityDelta:m.quantityDelta.toFixed(),reason:m.reason,createdAt:m.createdAt.toISOString(),actor:m.actor.displayName}))});
 }
 async detail(id:string,scope:TenantScope){return this.db.client.$transaction(tx=>this.view(tx,id,scope),{isolationLevel:'RepeatableRead',timeout:15000});}
 async overview(scope:TenantScope,transaction?:OrderTx){const read=async(tx:OrderTx)=>{
  const rows=await tx.materialRequest.findMany({where:{sourceItemId:{not:null},companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},orderBy:{createdAt:'desc'}});const requests=[];const shortages=[];
  // Allocate released unreserved stock once across open demand, oldest request first.
  const pool=new Map<string,InstanceType<typeof D>>();
  for(const row of [...rows].reverse()){const d=await this.view(tx,row.id,scope);requests.push({id:d.id,reference:d.reference,orderReference:d.orderReference,product:d.product});for(const l of d.lines){const available=pool.get(l.material.id)??new D(l.availability.available);const remaining=D.max(0,new D(l.quantity).minus(l.reserved).plus(l.blockedReserved).minus(l.issued));const shortage=D.max(0,remaining.minus(available));pool.set(l.material.id,D.max(0,available.minus(remaining)));if(shortage.gt(0))shortages.push({requestId:d.id,lineId:l.id,orderReference:d.orderReference,material:l.material.name,quantity:shortage.toFixed(),unit:l.unit.code,needAt:l.needAt});}}
  const materials=await tx.rawMaterial.findMany({orderBy:{code:'asc'}});const inventory=[];  for(const m of materials)inventory.push(await this.availability(tx,m.id,scope));
  return materialsOverviewSchema.parse({requests:requests.reverse(),inventory,shortages});
 };return transaction?read(transaction):this.db.client.$transaction(read,{isolationLevel:'RepeatableRead',timeout:15000});}
 async options(scope:TenantScope){
  const rows=await this.db.client.orderItem.findMany({where:{order:{status:{in:['ACCEPTED','IN_PRODUCTION','PARTIALLY_SHIPPED']},companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!}},include:{order:true,unit:true,product:{include:{bomRevision_product:{where:{status:'APPROVED',demoOnly:false}},productionTemplateVersion_product:{where:{status:'APPROVED',demoOnly:false}},qCSpecification_product:{where:{scope:'FINAL',status:'APPROVED',demoOnly:false}}}}},orderBy:{createdAt:'asc'}});
  return materialOptionsSchema.parse({items:rows.map(i=>({id:i.id,orderId:i.orderId,orderReference:i.order.reference,productId:i.productId,product:i.product.name,quantity:i.quantity.toFixed(),unit:i.unit.code,boms:i.product.bomRevision_product.map(b=>({id:b.id,revision:b.revision})),templates:i.product.productionTemplateVersion_product.map(t=>({id:t.id,version:t.version,name:t.name})),finalSpecifications:i.product.qCSpecification_product.map(s=>({id:s.id,version:s.version,code:s.code}))}))});
 }
}
