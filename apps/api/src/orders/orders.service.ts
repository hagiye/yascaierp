import { BadRequestException,ConflictException,Inject,Injectable,NotFoundException } from '@nestjs/common';
import { orderDetailSchema,orderListSchema,type NewOrder,type OrderDecision,type OrderQuery,type SessionUser,type TenantScope } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import type { Prisma,OrderAction } from '../generated/prisma/client.js';
import { orderRequest,type OrderTx } from './transaction.js';
import { OrderNotifications,orderEvents } from './notifications.js';
import { customerView,person,contractInclude,contractView } from './references.js';
import { demandLock,consumeConfirmed } from '../forecasting/consumption.js';
import { orderWorkflowSchema } from '@yascai/shared';
@Injectable()
export class OrdersService {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService,@Inject(OrderNotifications) private readonly notifications:OrderNotifications){}
 async create(input:NewOrder,actor:SessionUser,scope:TenantScope){
  const id=await orderRequest(this.database.client,input.idempotencyKey,actor,'ORDER_CONFIRMED',input,async(tx,requestHash)=>{
   await demandLock(tx);
   if(Date.parse(input.deliveryDueAt)<=Date.now())throw new BadRequestException('Delivery deadline must be in the future when confirming an order');
   const customer=await tx.customer.findFirst({where:{id:input.customerId,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!}});if(!customer?.active)throw new BadRequestException('Customer must be active in the selected tenant scope');
   const contract=await tx.contractReference.findFirst({where:{id:input.contractId,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!}});if(!contract || contract.customerId!==input.customerId || !contract.approvedAt || !contract.approvedById || !contract.approvalEvidence?.trim())throw new BadRequestException('Choose this customer’s externally approved contract/PO reference with evidence');
   const products=await tx.product.findMany({where:{id:{in:input.items.map(i=>i.productId)},active:true}});for(const item of input.items){if(!products.some(p=>p.id===item.productId && p.unitId===item.unitId))throw new BadRequestException('Each line must use an active product in its stock unit');}
   const order=await tx.salesOrder.create({data:{reference:input.reference,idempotencyKey:input.idempotencyKey,customerId:input.customerId,contractId:input.contractId,deliveryDueAt:new Date(input.deliveryDueAt),requirements:input.requirements,createdById:actor.id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!,status:'CONFIRMED',confirmedAt:new Date(),orderItem_order:{create:input.items.map((item,i)=>({...item,lineNumber:i+1}))}}});
   await consumeConfirmed(tx,order.id);
   await this.transitionEvidence(tx,{id:order.id,reference:order.reference,version:0,fromStatus:null,toStatus:'CONFIRMED',action:'CONFIRM',reason:'Marketing recorded a confirmed customer order',key:input.idempotencyKey,requestHash},actor);return order.id;
  });return this.detail(id,scope);
 }
 private async transitionEvidence(tx:OrderTx,input:{id:string;reference:string;version:number;fromStatus:'CONFIRMED'|'CLARIFICATION_REQUIRED'|null;toStatus:'CONFIRMED'|'CLARIFICATION_REQUIRED'|'ACCEPTED';action:OrderAction;reason:string;key:string;requestHash:string},actor:SessionUser){
  const transition=await tx.orderTransition.create({data:{orderId:input.id,actorId:actor.id,action:input.action,fromStatus:input.fromStatus,toStatus:input.toStatus,version:input.version,reason:input.reason,idempotencyKey:input.key}});
  await tx.auditEntry.create({data:{actorId:actor.id,action:orderEvents[input.action],entityType:'SalesOrder',entityId:input.id,priorState:{status:input.fromStatus,version:input.version===0?null:input.version-1},currentState:{status:input.toStatus,version:input.version,transitionId:transition.id},reason:input.reason}});
  await this.notifications.publish(tx,{orderId:input.id,transitionId:transition.id,reference:input.reference,action:input.action,actorId:actor.id,key:input.key,requestHash:input.requestHash,version:input.version});
 }
 async decide(id:string,action:'ACCEPT'|'REQUEST_CLARIFICATION'|'RESPOND_CLARIFICATION',input:OrderDecision,actor:SessionUser,scope:TenantScope){
  await orderRequest(this.database.client,input.idempotencyKey,actor,orderEvents[action],{id,...input},async(tx,requestHash)=>{
   const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "SalesOrder" WHERE id=${id}::uuid AND "companyId"=${scope.companyId}::uuid AND "branchId"=${scope.branchId!}::uuid AND "departmentId"=${scope.departmentId!}::uuid FOR UPDATE`;if(!rows.length)throw new NotFoundException('Order not found');
   const order=await tx.salesOrder.findFirstOrThrow({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!}});if(!order.confirmedAt)throw new NotFoundException('Confirmed order not found');
   const from=action==='RESPOND_CLARIFICATION'?'CLARIFICATION_REQUIRED':'CONFIRMED';const to=action==='ACCEPT'?'ACCEPTED':action==='REQUEST_CLARIFICATION'?'CLARIFICATION_REQUIRED':'CONFIRMED';
   if(order.status!==from || order.version!==input.expectedVersion)throw new ConflictException('Order has changed or this transition is not permitted. Reload its latest status.');
   const next=await tx.salesOrder.update({where:{id},data:{status:to,version:{increment:1}}});
   await this.transitionEvidence(tx,{id,reference:order.reference,version:next.version,fromStatus:from,toStatus:to,action,reason:input.reason,key:input.idempotencyKey,requestHash},actor);return id;
  });return this.detail(id,scope);
 }
 async list(query:OrderQuery,scope:TenantScope,inbox=false){
  const where:Prisma.SalesOrderWhereInput={companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!,confirmedAt:{not:null},...(query.status?{status:query.status}:{}),...(inbox?{status:'CONFIRMED'}:{}),...(query.customerId?{customerId:query.customerId}:{}),...(query.productId?{orderItem_order:{some:{productId:query.productId}}}:{}),...(query.dueFrom||query.dueTo?{deliveryDueAt:{...(query.dueFrom?{gte:new Date(query.dueFrom)}:{}),...(query.dueTo?{lte:new Date(query.dueTo)}:{})}}:{}),...(query.q?{OR:[{reference:{contains:query.q,mode:'insensitive'}},{customer:{name:{contains:query.q,mode:'insensitive'}}},{contract:{reference:{contains:query.q,mode:'insensitive'}}}]}:{})};
  const [rows,total]=await this.database.client.$transaction([this.database.client.salesOrder.findMany({where,include:{customer:true,_count:{select:{orderItem_order:true}}},orderBy:[{deliveryDueAt:'asc'},{id:'asc'}],skip:(query.page-1)*query.pageSize,take:query.pageSize}),this.database.client.salesOrder.count({where})]);
  return orderListSchema.parse({items:rows.map(o=>({id:o.id,reference:o.reference,status:o.status,version:o.version,createdAt:o.createdAt.toISOString(),confirmedAt:o.confirmedAt?.toISOString()??null,deliveryDueAt:o.deliveryDueAt.toISOString(),customer:customerView(o.customer),itemCount:o._count.orderItem_order})),total,page:query.page,pageSize:query.pageSize});
 }
 async detail(id:string,scope:TenantScope){
  const o=await this.database.client.salesOrder.findFirst({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!,confirmedAt:{not:null}},include:{customer:true,contract:{include:contractInclude},createdBy:person,orderItem_order:{include:{product:true,unit:true},orderBy:{lineNumber:'asc'}},transitions:{include:{actor:person},orderBy:{version:'asc'}},fulfillmentEvents:{include:{actor:person},orderBy:{version:'asc'}}}});if(!o)throw new NotFoundException('Confirmed order not found');
  return orderDetailSchema.parse({id:o.id,reference:o.reference,status:o.status,version:o.version,createdAt:o.createdAt.toISOString(),confirmedAt:o.confirmedAt?.toISOString()??null,deliveryDueAt:o.deliveryDueAt.toISOString(),customer:customerView(o.customer),itemCount:o.orderItem_order.length,requirements:o.requirements??'',contract:contractView(o.contract),createdBy:o.createdBy,items:o.orderItem_order.map(i=>({id:i.id,lineNumber:i.lineNumber,quantity:i.quantity.toFixed(),product:{id:i.product.id,code:i.product.code,name:i.product.name},unit:{id:i.unit.id,code:i.unit.code,name:i.unit.name}})),timeline:[...o.transitions,...o.fulfillmentEvents].sort((a,b)=>a.version-b.version).map(t=>({id:t.id,createdAt:t.createdAt.toISOString(),action:t.action,fromStatus:t.fromStatus,toStatus:t.toStatus,version:t.version,reason:t.reason,actor:t.actor}))});
 }

  async workflow(id:string,scope:TenantScope){
   const order=await this.database.client.salesOrder.findUnique({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{customer:true,orderItem_order:{include:{productionBatch_orderItem:{include:{batchStage_batch:true,qARelease_batch:true,finishedGoodsLot_batch:true}},shipmentItem_orderItem:{include:{shipment:true}}}}}});
   if(!order||!order.confirmedAt)throw new NotFoundException('Confirmed order not found');
   const node=(nodeId:string,label:string,department:string,status:'PENDING'|'ACTION_REQUIRED'|'PASSED'|'BLOCKED'|'FAILED',responsible:string|null,timestamp:Date|null,link:string,detail:string)=>({id:nodeId,label,department,status,responsible,timestamp:timestamp?.toISOString()??null,link,detail});
   const confirmed=node('marketing-confirmed','Marketing confirmed order','Marketing','PASSED','Marketing',order.confirmedAt,`/orders/${order.id}`,'Confirmed customer commitment');
   const accepted=order.status==='CONFIRMED'?node('production-acceptance','Production acceptance','Production','ACTION_REQUIRED','Production',null,`/orders/${order.id}`,'Production acceptance or clarification is next'):node('production-acceptance','Production acceptance','Production','PASSED','Production',order.confirmedAt,`/orders/${order.id}`,'Production has progressed beyond confirmation');
   const parent=[confirmed,accepted,
    node('materials','BOM / material check','Store','PENDING','Store',null,`/orders/${order.id}`,'Approved BOM and usable stock determine readiness'),
    node('production','Production batch','Production','PENDING','Production',null,`/manufacturing`,`Manufacturing stages and mandatory QC gates`),
    node('qa','Final QA release','QA','PENDING','QA Manager',null,`/qa-release`,`Independent QA Manager release`),
    node('store','Pre-delivery Store receipt','Store','PENDING','Store',null,`/pre-delivery`,`Released stock becomes shipment eligible after receipt`),
    node('dispatch','Dispatch / shipment','Dispatch','PENDING','Dispatch',null,`/shipping`,`Delivery note and confirmed shipment`)];
   const batches=order.orderItem_order.flatMap(item=>item.productionBatch_orderItem.map(batch=>{
    const failed=batch.batchStage_batch.some(stage=>['QC_FAILED','ON_HOLD','REWORK','AWAITING_RETEST'].includes(stage.status));
    const passed=batch.batchStage_batch.length>0&&batch.batchStage_batch.every(stage=>stage.status==='PASSED');
    const released=batch.qARelease_batch.length>0;
    const received=batch.finishedGoodsLot_batch.length>0;
    const shipped=item.shipmentItem_orderItem.length>0;
    const nodes=[
     node(`batch-${batch.id}-created`,`Batch ${batch.reference}`,'Production',batch.status==='ON_HOLD'||failed?'BLOCKED':'PENDING','Production',batch.createdAt,`/manufacturing/${batch.id}`,'Production batch record'),
     node(`batch-${batch.id}-stages`,`Product stages + QC gates`,`QC`,failed?'FAILED':passed?'PASSED':'PENDING',failed?'QC Technician':'QC Team',batch.batchStage_batch.find(s=>s.status==='QC_FAILED'||s.status==='ON_HOLD')?.completedAt??null,`/qc`,`Every mandatory stage must pass`),
     node(`batch-${batch.id}-qa`,`QA Manager sign-off`,`QA`,released?'PASSED':'PENDING','QA Manager',batch.qARelease_batch[0]?.createdAt??null,`/qa-release`,`Independent final release`),
     node(`batch-${batch.id}-store`,`Pre-delivery receipt`,`Store`,received?'PASSED':'PENDING','Store',batch.finishedGoodsLot_batch[0]?.createdAt??null,`/pre-delivery`,`Store receipt before dispatch`),
     node(`batch-${batch.id}-dispatch`,`Shipment`,`Dispatch`,shipped?'PASSED':'PENDING','Dispatch',item.shipmentItem_orderItem[0]?.shipment.shippedAt??null,`/shipping`,`Confirmed shipment allocation`)];
    return {id:batch.id,reference:batch.reference,status:batch.status,nodes};
   }));
   let blockingGate:string|null=null,nextAction:string|null=null;
   if(batches.some(b=>b.nodes.some(n=>n.status==='FAILED'||n.status==='BLOCKED'))){blockingGate='Mandatory QC hold';nextAction='Document disposition and complete authorized rework/retest';}
   else if(order.status==='CONFIRMED'){blockingGate='Production acceptance';nextAction='Accept the order or request clarification';}
   else if(batches.length===0){blockingGate='Material/BOM and batch preparation';nextAction='Prepare approved material allocation and production batch';}
   else if(batches.some(b=>b.status==='ON_HOLD')){blockingGate='Batch hold';nextAction='Resolve hold through authorized QC disposition';}
   return orderWorkflowSchema.parse({orderId:order.id,reference:order.reference,status:order.status,batches,nodes:parent,blockingGate,nextAction});
  }
}
