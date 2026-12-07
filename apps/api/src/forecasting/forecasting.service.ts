import { planningPeriods } from './planning-periods.js';
import { incomingUsableOnHand } from '../materials/incoming-balance.js';
import { BadRequestException,ConflictException,Inject,Injectable,NotFoundException } from '@nestjs/common';
import { forecastPeriod,forecastListSchema,forecastOptionsSchema,demandPlanViewSchema,baselineViewSchema,planningRunViewSchema,planningRunListSchema,productionPlanViewSchema,productionPlanListSchema,type ForecastCreate,type ForecastRevisionInput,type ForecastReviewInput,type DemandPlanInput,type PlanningRunInput,type ProductionPlanInput,type ForecastBucket,type SessionUser } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { OrderNotifications } from '../orders/notifications.js';
import { orderRequest,type OrderTx } from '../orders/transaction.js';
import { D,demand } from '../materials/calculation.js';
import { json } from '../manufacturing/gates.js';
import { activeForecasts,consumeConfirmed,demandLock } from './consumption.js';
import { incomingPassed } from '../materials/incoming.js';
const named=(v:{id:string;code:string;name:string})=>({id:v.id,code:v.code,name:v.name});
@Injectable()
export class ForecastingService {
 constructor(@Inject(DatabaseService) private readonly db:DatabaseService,@Inject(OrderNotifications) private readonly events:OrderNotifications){}
 private async evidence(tx:OrderTx,id:string,actor:SessionUser,key:string,reason:string,hash:string,action:string,prior:unknown,current:unknown){await tx.auditEntry.create({data:{entityType:'Forecast',entityId:id,actorId:actor.id,action,reason,priorState:json(prior),currentState:json(current)}});await this.events.publishWorkflow(tx,{id,entityType:'Forecast',actorId:actor.id,key,requestHash:hash,action,reason,roles:['MARKETING','PRODUCTION'],link:'/forecasting'});}
 async options(){const [customers,products]=await Promise.all([this.db.client.customer.findMany({where:{active:true},include:{contractReference_customer:{where:{approvedAt:{not:null}}}},orderBy:{code:'asc'}}),this.db.client.product.findMany({where:{active:true},include:{unit:true},orderBy:{code:'asc'}})]);return forecastOptionsSchema.parse({customers:customers.map(c=>({...named(c),contracts:c.contractReference_customer.map(v=>({id:v.id,reference:v.reference}))})),products:products.map(p=>({...named(p),unitId:p.unitId,unit:p.unit.code}))});}
 async list(){return this.db.client.$transaction(async tx=>forecastListSchema.parse(await this.views(tx)),{isolationLevel:'RepeatableRead',timeout:15000});}
 private async views(tx:OrderTx){const rows=await activeForecasts(tx);const actors=await tx.user.findMany({where:{id:{in:rows.flatMap(v=>v.line.revisions.map(r=>r.actorId))}},select:{id:true,displayName:true}});return rows.map(({line:l,revision:r})=>{const consumed=l.consumptions.reduce((s,c)=>s.plus(c.quantity),new D(0));return {id:l.id,forecastId:l.forecastId,reference:l.forecast.reference,customer:named(l.forecast.customer),contract:l.forecast.contract?{id:l.forecast.contract.id,reference:l.forecast.contract.reference}:null,product:named(l.product),unit:named(l.unit),activeRevisionId:r?.id??null,consumed:consumed.toFixed(),residual:D.max(0,new D(r?.quantity??0).minus(consumed)).toFixed(),revisions:l.revisions.map(v=>({id:v.id,version:v.version,createdAt:v.createdAt.toISOString(),bucket:v.bucket,periodStart:v.periodStart.toISOString(),periodEnd:v.periodEnd.toISOString(),expectedAt:v.expectedAt.toISOString(),quantity:v.quantity.toFixed(),source:v.source,confidence:v.confidence,sourceReference:v.sourceReference,notes:v.notes,actor:actors.find(a=>a.id===v.actorId)?.displayName??'',status:v.reviews[0]?.decision??'DRAFT',reviewReason:v.reviews[0]?.reason??null})),consumptions:l.consumptions.map(c=>({id:c.id,orderId:c.orderItem.orderId,orderReference:c.orderItem.order.reference,orderItemId:c.orderItemId,revisionId:c.revisionId,quantity:c.quantity.toFixed()}))};});}
 private async revision(tx:OrderTx,lineId:string,input:ForecastRevisionInput,actor:SessionUser){const last=await tx.forecastRevision.findFirst({where:{lineId},orderBy:{version:'desc'}});if((last?.version??0)!==input.expectedVersion)throw new ConflictException('Forecast changed; reload its latest revision');const p=forecastPeriod(input.date,input.bucket);const consumed=await tx.forecastConsumption.count({where:{lineId}});if(consumed&&last&&(last.periodStart.toISOString()!==p.start||last.periodEnd.toISOString()!==p.end))throw new ConflictException('Consumed periods retain their original bucket; create another line for a different period');return tx.forecastRevision.create({data:{lineId,version:input.expectedVersion+1,bucket:input.bucket,periodStart:new Date(p.start),periodEnd:new Date(p.end),expectedAt:new Date(input.expectedAt),quantity:input.quantity,source:input.source,confidence:input.confidence,sourceReference:input.sourceReference,notes:input.notes,actorId:actor.id}});}
 async create(input:ForecastCreate,actor:SessionUser){const v=input.revision;const id=await orderRequest(this.db.client,v.idempotencyKey,actor,'FORECAST_CHANGED',input,async(tx,hash)=>{await demandLock(tx);if(v.expectedVersion!==0)throw new BadRequestException('New forecasts start at version zero');const c=await tx.customer.findUnique({where:{id:input.customerId}}),p=await tx.product.findUnique({where:{id:input.productId}});if(!c?.active||!p?.active)throw new BadRequestException('Active customer and product required');if(input.contractId){const contract=await tx.contractReference.findUnique({where:{id:input.contractId}});if(!contract?.approvedAt||contract.customerId!==c.id)throw new BadRequestException('Choose this customer’s approved contract reference');}if(v.source==='CONTRACT_SCHEDULE'&&!input.contractId)throw new BadRequestException('Contract schedule requires an approved contract reference');const book=await tx.customerForecast.create({data:{reference:input.reference,customerId:c.id,contractId:input.contractId,actorId:actor.id}});const line=await tx.forecastLine.create({data:{forecastId:book.id,productId:p.id,unitId:p.unitId}});const r=await this.revision(tx,line.id,v,actor);await this.evidence(tx,line.id,actor,v.idempotencyKey,v.reason,hash,'FORECAST_CHANGED',{}, {revisionId:r.id,version:r.version});return line.id;});return (await this.list()).find(l=>l.id===id)!;}
 async revise(id:string,input:ForecastRevisionInput,actor:SessionUser){await orderRequest(this.db.client,input.idempotencyKey,actor,'FORECAST_CHANGED',{id,...input},async(tx,hash)=>{await demandLock(tx);const l=await tx.forecastLine.findUnique({where:{id},include:{forecast:true}});if(!l)throw new NotFoundException('Forecast line not found');if(input.source==='CONTRACT_SCHEDULE'&&!l.forecast.contractId)throw new BadRequestException('Contract schedule requires an approved contract reference');const r=await this.revision(tx,id,input,actor);await this.evidence(tx,id,actor,input.idempotencyKey,input.reason,hash,'FORECAST_CHANGED',{version:input.expectedVersion},{revisionId:r.id,version:r.version});return id;});return (await this.list()).find(l=>l.id===id)!;}
 async review(id:string,input:ForecastReviewInput,actor:SessionUser){const lineId=await orderRequest(this.db.client,input.idempotencyKey,actor,'FORECAST_REVIEWED',{id,...input},async(tx,hash)=>{await demandLock(tx);const r=await tx.forecastRevision.findUnique({where:{id},include:{line:{include:{forecast:true}}}});if(!r)throw new NotFoundException('Revision not found');const latest=await tx.forecastRevision.findFirst({where:{lineId:r.lineId},orderBy:{version:'desc'}});if(latest?.id!==r.id)throw new ConflictException('Review the latest revision');if(input.decision==='REVIEWED'){const all=await activeForecasts(tx);if(all.some(({line:l,revision:v})=>l.id!==r.lineId&&v&&l.forecast.customerId===r.line.forecast.customerId&&l.productId===r.line.productId&&v.periodStart<r.periodEnd&&v.periodEnd>r.periodStart))throw new ConflictException('Reviewed periods for this customer/product cannot overlap');}await tx.forecastReview.create({data:{revisionId:id,actorId:actor.id,decision:input.decision,reason:input.reason}});if(input.decision==='REVIEWED')await consumeConfirmed(tx);await this.evidence(tx,r.lineId,actor,input.idempotencyKey,input.reason,hash,'FORECAST_REVIEWED',{status:'DRAFT'},{revisionId:id,status:input.decision});return r.lineId;});return (await this.list()).find(l=>l.id===lineId)!;}
 async baseline(customerId:string,productId:string,bucket:ForecastBucket){const product=await this.db.client.product.findUnique({where:{id:productId},include:{unit:true}});if(!product)throw new NotFoundException('Product not found');const today=new Date(Date.now()+3*3600000).toISOString().slice(0,10);let end=forecastPeriod(today,bucket).start;const periods=[];for(let i=0;i<3;i++){const previousDate=new Date(Date.parse(end)+3*3600000-86400000).toISOString().slice(0,10);const p=forecastPeriod(previousDate,bucket);const items=await this.db.client.orderItem.findMany({where:{productId,unitId:product.unitId,order:{customerId,confirmedAt:{not:null},status:{notIn:['DRAFT','CANCELLED']},deliveryDueAt:{gte:new Date(p.start),lt:new Date(p.end)}}}});periods.unshift({start:p.start,end:p.end,quantity:items.reduce((s,v)=>s.plus(v.quantity),new D(0)).toFixed(),orderCount:items.length});end=p.start;}const enough=periods.every(p=>p.orderCount>0);return baselineViewSchema.parse({method:'MEAN_LAST_3_COMPLETED_PERIODS',confidence:enough?(periods.every(p=>p.orderCount>=2)?'MEDIUM':'LOW'):'INSUFFICIENT_HISTORY',quantity:enough?periods.reduce((s,p)=>s.plus(p.quantity),new D(0)).div(3).toDecimalPlaces(6).toFixed():null,unit:product.unit.code,periods});}
 async createPlan(input:DemandPlanInput,actor:SessionUser){const id=await orderRequest(this.db.client,input.idempotencyKey,actor,'DEMAND_PLAN_CREATED',input,async(tx,hash)=>{await demandLock(tx);const fromAt=new Date(input.from+'T00:00:00+03:00'),toAt=new Date(input.to+'T00:00:00+03:00');const now=await tx.$queryRaw<{now:Date}[]>`SELECT transaction_timestamp() AS now`;const plan=await tx.demandPlan.create({data:{fromAt,toAt,bucket:input.bucket,cutoff:now[0]!.now,actorId:actor.id}});const items=await tx.orderItem.findMany({where:{order:{confirmedAt:{not:null},status:{notIn:['DRAFT','CANCELLED']},deliveryDueAt:{lt:toAt}}},include:{order:{include:{customer:true}},shipmentItem_orderItem:{where:{shipment:{status:'CONFIRMED'}}}}});for(const item of items){const q=D.max(0,new D(item.quantity).minus(item.shipmentItem_orderItem.reduce((s,v)=>s.plus(v.quantity),new D(0))));if(q.gt(0))await tx.demandPlanLine.create({data:{planId:plan.id,productId:item.productId,unitId:item.unitId,orderItemId:item.id,source:'CONFIRMED',needAt:item.order.deliveryDueAt,quantity:q.toFixed(),snapshot:{orderId:item.orderId,reference:item.order.reference,customer:item.order.customer.name,original:item.quantity.toFixed(),open:q.toFixed()}}});}for(const {line:l,revision:r} of await activeForecasts(tx)){if(!r||r.periodEnd<=fromAt||r.periodStart>=toAt)continue;const consumed=l.consumptions.reduce((s,c)=>s.plus(c.quantity),new D(0)),q=D.max(0,new D(r.quantity).minus(consumed));if(q.gt(0))await tx.demandPlanLine.create({data:{planId:plan.id,productId:l.productId,unitId:l.unitId,revisionId:r.id,source:'FORECAST',needAt:r.expectedAt,quantity:q.toFixed(),snapshot:{forecastLineId:l.id,reference:l.forecast.reference,customer:l.forecast.customer.name,forecast:r.quantity.toFixed(),consumed:consumed.toFixed(),residual:q.toFixed()}}});}await this.evidence(tx,plan.id,actor,input.idempotencyKey,input.reason,hash,'DEMAND_PLAN_CREATED',{}, {planId:plan.id,cutoff:plan.cutoff.toISOString()});return plan.id;},'RepeatableRead');return this.plan(id);}
 async plans(){return this.db.client.demandPlan.findMany({select:{id:true,createdAt:true,fromAt:true,toAt:true,bucket:true},orderBy:{createdAt:'desc'},take:50});}
 async plan(id:string){const p=await this.db.client.demandPlan.findUnique({where:{id},include:{lines:{include:{product:true,unit:true},orderBy:[{needAt:'asc'},{id:'asc'}]}}});if(!p)throw new NotFoundException('Demand plan not found');return demandPlanViewSchema.parse({id:p.id,bucket:p.bucket,createdAt:p.createdAt.toISOString(),cutoff:p.cutoff.toISOString(),fromAt:p.fromAt.toISOString(),toAt:p.toAt.toISOString(),lines:p.lines.map(l=>{const s=l.snapshot as {orderId?:string;reference:string;customer:string;forecastLineId?:string};return {id:l.id,product:named(l.product),unit:named(l.unit),source:l.source,orderId:s.orderId??null,orderItemId:l.orderItemId,revisionId:l.revisionId,forecastLineId:s.forecastLineId??null,reference:s.reference,customer:s.customer,needAt:l.needAt.toISOString(),quantity:l.quantity.toFixed()};})});}

 private ceilMultiple(quantity:InstanceType<typeof D>,moq:InstanceType<typeof D>,multiple:InstanceType<typeof D>){
  let q=D.max(quantity,moq);
  if(multiple.gt(0)){const n=q.div(multiple).toDecimalPlaces(0,D.ROUND_CEIL);q=n.mul(multiple);}
  return q.toDecimalPlaces(6,D.ROUND_CEIL);
 }
 private async planningConversion(tx:OrderTx,fromUnitId:string,toUnitId:string){
  if(fromUnitId===toUnitId)return '1';
  const direct=await tx.unitConversion.findUnique({where:{fromUnitId_toUnitId:{fromUnitId,toUnitId}}});
  if(!direct)throw new ConflictException('An explicit unit conversion is required for MRP');
  return direct.factor.toFixed();
 }
 async createPlanningRun(input:PlanningRunInput,actor:SessionUser){
  const id=await orderRequest(this.db.client,input.idempotencyKey,actor,'MRP_RUN_CREATED',input,async(tx,hash)=>{
   await demandLock(tx);
   const fromAt=new Date(input.from+'T00:00:00+03:00'),toAt=new Date(input.to+'T00:00:00+03:00');
   const now=await tx.$queryRaw<{now:Date}[]>`SELECT transaction_timestamp() AS now`;
   const cutoff=now[0]!.now;
   const plan= input.demandPlanId
    ?await tx.demandPlan.findUnique({where:{id:input.demandPlanId},include:{lines:{include:{product:true,unit:true},orderBy:[{needAt:'asc'},{id:'asc'}]}}})
    :await tx.demandPlan.findFirst({where:{fromAt:{lte:fromAt},toAt:{gte:toAt}},include:{lines:{include:{product:true,unit:true},orderBy:[{needAt:'asc'},{id:'asc'}]}},orderBy:{createdAt:'desc'}});
   if(!plan)throw new BadRequestException('Create a demand plan covering the MRP horizon first');
   const periods=planningPeriods(input.from,input.to,input.bucket);
   const gross=new Map<string,InstanceType<typeof D>>();
   const trace=new Map<string,{lineIds:string[];bomIds:string[]}>();
   for(const line of plan.lines){
    const need=line.needAt.getTime();
    if(need<Date.parse(fromAt.toISOString())||need>=Date.parse(toAt.toISOString()))continue;
    const period=periods.find(p=>need>=Date.parse(p.start)&&need<Date.parse(p.end));
    if(!period)continue;
    const bom=await tx.bomRevision.findFirst({where:{productId:line.productId,status:'APPROVED',demoOnly:false,approvedAt:{not:null},productionApprovedById:{not:null},qaApprovedById:{not:null}},include:{bomLine_bom:{include:{material:true,unit:true},orderBy:{lineNumber:'asc'}}},orderBy:{revision:'desc'}});
    if(!bom||bom.bomLine_bom.length===0)throw new ConflictException(`No approved non-demo BOM is available for ${line.product.name}`);
    const outputConversion=await this.planningConversion(tx,line.unitId,bom.unitId);
    for(const bomLine of bom.bomLine_bom){
     if(bomLine.material.demoOnly||!bomLine.material.active)throw new ConflictException(`MRP cannot use demo or inactive material ${bomLine.material.name}`);
     const materialConversion=await this.planningConversion(tx,bomLine.unitId,bomLine.material.unitId);
     const quantity=new D(demand(line.quantity.toFixed(),outputConversion,bom.baseQuantity.toFixed(),bom.yieldFactor.toFixed(),bomLine.quantity.toFixed(),materialConversion));
     const key=`${bomLine.materialId}|${period.start}`;
     gross.set(key,(gross.get(key)??new D(0)).plus(quantity));
     const traceKey=`${bomLine.materialId}|${period.start}`;
     const t=trace.get(traceKey)??{lineIds:[],bomIds:[]};if(!t.lineIds.includes(line.id))t.lineIds.push(line.id);if(!t.bomIds.includes(bom.id))t.bomIds.push(bom.id);trace.set(traceKey,t);
    }
   }
   const materialIds=[...new Set([...gross.keys()].map(k=>k.split('|')[0]!))];
   if(materialIds.length===0)throw new BadRequestException('The demand plan contains no approved BOM requirements in this horizon');
   const run=await tx.planningRun.create({data:{idempotencyKey:input.idempotencyKey,reason:input.reason,cutoff,fromAt,toAt,bucket:input.bucket,demandPlanId:plan.id,actorId:actor.id,assumptions:json({baseCurrency:'ETB',horizonDays:Math.ceil((toAt.getTime()-fromAt.getTime())/86400000),rounding:'CEILING_6_DECIMAL_PLACES'})}});
   for(const materialId of materialIds){
    const material=await tx.rawMaterial.findUniqueOrThrow({where:{id:materialId},include:{unit:true}});
    const lots=await tx.rawMaterialLot.findMany({where:{materialId,unitId:material.unitId},include:{unit:true}});
    let opening= new D(0);
    let reservations=new D(0);
    for(const lot of lots){if(await incomingPassed(tx,lot.id)){opening=opening.plus(incomingUsableOnHand(lot));reservations=reservations.plus(lot.reservedQuantity.toFixed());}}
    const activeReservations=await tx.stockReservation.aggregate({where:{lot:{materialId},status:'ACTIVE'},_sum:{quantity:true}});
    reservations=new D(activeReservations._sum.quantity?.toFixed()??reservations.toFixed());
    let carry=D.max(0,opening.minus(reservations));
    const scheduled=new Map<string,InstanceType<typeof D>>();
    const purchaseLines=await tx.purchaseRequestLine.findMany({where:{materialId,unitId:material.unitId,request:{workflowManaged:true,status:{in:['APPROVED','PARTIALLY_RECEIVED','RECEIVED']},purchaseReference:{not:null}}},include:{request:{include:{supplier:true}},goodsReceiptLine_purchaseLine:{include:{rawMaterialLot_receiptLine:true}}}});
    for(const purchase of purchaseLines){
     const received=purchase.goodsReceiptLine_purchaseLine.reduce((sum,r)=>sum.plus(r.quantity.toFixed()),new D(0));
     const remaining=D.max(0,purchase.quantity.minus(received));
     if(remaining.lte(0)||purchase.needAt.getTime()<fromAt.getTime()||purchase.needAt.getTime()>=toAt.getTime())continue;
     const period=periods.find(p=>purchase.needAt.getTime()>=Date.parse(p.start)&&purchase.needAt.getTime()<Date.parse(p.end));
     if(period)scheduled.set(period.start,(scheduled.get(period.start)??new D(0)).plus(remaining));
    }
    for(const period of periods){
     const grossRequirement=gross.get(`${materialId}|${period.start}`)??new D(0);
     const scheduledReceipts=scheduled.get(period.start)??new D(0);
     const safety=D.max(material.safetyStock,material.minimumStock).plus(material.safetyStock.mul(material.safetyBufferDays).div(30).toDecimalPlaces(6,D.ROUND_CEIL));
     const ending=carry.plus(scheduledReceipts).minus(grossRequirement);
     const shortage=D.max(0,safety.minus(ending));
     let planned=new D(0);
     if(shortage.gt(0))planned=this.ceilMultiple(shortage,material.moq,material.orderMultiple);
     const needAt=new Date(period.end);
     const leadDays=material.supplierLeadDays+material.productionToPortDays+material.customsDays+material.receivingDays+material.inspectionDays+material.safetyBufferDays;
     const latest=planned.gt(0)?new Date(needAt.getTime()-leadDays*86400000):null;
     const infeasible=!!latest&&latest.getTime()<cutoff.getTime();
     await tx.planningProjection.create({data:{runId:run.id,materialId,unitId:material.unitId,periodStart:new Date(period.start),periodEnd:new Date(period.end),grossRequirement:grossRequirement.toFixed(),openingInventory:carry.toFixed(),reservations:reservations.toFixed(),scheduledReceipts:scheduledReceipts.toFixed(),safetyStock:safety.toFixed(),endingInventory:D.max(0,ending).toFixed(),shortage:shortage.toFixed(),plannedPurchase:planned.toFixed(),latestOrderAt:latest,infeasible,trace:json({demandPlanLineIds:trace.get(`${materialId}|${period.start}`)?.lineIds??[],bomIds:trace.get(`${materialId}|${period.start}`)?.bomIds??[]})}});
     carry=D.max(0,ending.plus(planned));
     if(planned.gt(0)&&latest){
      const prior=await tx.purchaseRequestLine.findFirst({where:{materialId,unitId:material.unitId,request:{workflowManaged:true}},include:{request:{include:{supplier:true}}},orderBy:{createdAt:'desc'}});
      const unitCost=prior&&prior.estimatedUnitCost.gt(0)?prior.estimatedUnitCost:material.estimatedUnitCost;
      const landedUnit=prior&&prior.estimatedLandedCost.gt(0)?prior.estimatedLandedCost.div(prior.quantity):material.estimatedLandedCost.gt(0)?material.estimatedLandedCost:unitCost;
      const landed=planned.mul(landedUnit).toDecimalPlaces(6,D.ROUND_CEIL);
      const base=landed.mul(material.exchangeRateToBase).toDecimalPlaces(6,D.ROUND_CEIL);
      await tx.purchaseRecommendation.create({data:{runId:run.id,materialId,unitId:material.unitId,supplierId:prior?.request.supplierId??null,quantity:planned.toFixed(),needAt:needAt,latestOrderAt:latest,currency:material.planningCurrency,estimatedUnitCost:unitCost.toFixed(),exchangeRate:material.exchangeRateToBase.toFixed(),landedCost:landed.toFixed(),baseCurrencyBudget:base.toFixed(),infeasible,status:'PROPOSED',assumptions:json({supplierLeadDays:material.supplierLeadDays,productionToPortDays:material.productionToPortDays,customsDays:material.customsDays,receivingDays:material.receivingDays,inspectionDays:material.inspectionDays,safetyBufferDays:material.safetyBufferDays,moq:material.moq.toFixed(),orderMultiple:material.orderMultiple.toFixed(),imported:material.imported}),paymentMilestones:json([{date:latest.toISOString(),amount:base.mul('0.30').toDecimalPlaces(6,D.ROUND_CEIL).toFixed(),currency:'ETB',kind:'FORECAST'},{date:needAt.toISOString(),amount:base.toDecimalPlaces(6,D.ROUND_CEIL).toFixed(),currency:'ETB',kind:'FORECAST'}])}});
     }
    }
   }
   await tx.auditEntry.create({data:{actorId:actor.id,action:'MRP_RUN_CREATED',entityType:'PlanningRun',entityId:run.id,reason:input.reason,priorState:json({}),currentState:json({demandPlanId:plan.id,from:input.from,to:input.to,bucket:input.bucket})}});
   await this.events.publishWorkflow(tx,{id:run.id,entityType:'PlanningRun',actorId:actor.id,key:input.idempotencyKey,requestHash:hash,action:'MRP_RUN_CREATED',reason:input.reason,roles:['PRODUCTION','GENERAL_MANAGER'],link:'/planning'});
   return run.id;
  },'RepeatableRead');
  return this.planningRunView(id);
 }
 private async planningRunView(id:string){
  const r=await this.db.client.planningRun.findUnique({where:{id},include:{projections:{include:{material:true,unit:true},orderBy:[{periodStart:'asc'},{material:{code:'asc'}}]},recommendations:{include:{material:true,unit:true,supplier:true},orderBy:[{needAt:'asc'},{material:{code:'asc'}}]}}});
  if(!r)throw new NotFoundException('Planning run not found');
  const assumptions=r.assumptions as {baseCurrency:string;horizonDays:number;rounding:string};
  return planningRunViewSchema.parse({id:r.id,createdAt:r.createdAt.toISOString(),cutoff:r.cutoff.toISOString(),fromAt:r.fromAt.toISOString(),toAt:r.toAt.toISOString(),bucket:r.bucket,demandPlanId:r.demandPlanId,reason:r.reason,assumptions,projections:r.projections.map(p=>({id:p.id,periodStart:p.periodStart.toISOString(),periodEnd:p.periodEnd.toISOString(),material:named(p.material),unit:named(p.unit),grossRequirement:p.grossRequirement.toFixed(),openingInventory:p.openingInventory.toFixed(),reservations:p.reservations.toFixed(),scheduledReceipts:p.scheduledReceipts.toFixed(),safetyStock:p.safetyStock.toFixed(),endingInventory:p.endingInventory.toFixed(),shortage:p.shortage.toFixed(),plannedPurchase:p.plannedPurchase.toFixed(),latestOrderAt:p.latestOrderAt?.toISOString()??null,infeasible:p.infeasible,trace:p.trace as {demandPlanLineIds:string[];bomIds:string[]}})),recommendations:r.recommendations.map(q=>({id:q.id,material:named(q.material),unit:named(q.unit),supplier:q.supplier?named(q.supplier):null,quantity:q.quantity.toFixed(),needAt:q.needAt.toISOString(),latestOrderAt:q.latestOrderAt.toISOString(),currency:q.currency,estimatedUnitCost:q.estimatedUnitCost.toFixed(),exchangeRate:q.exchangeRate.toFixed(),landedCost:q.landedCost.toFixed(),baseCurrencyBudget:q.baseCurrencyBudget.toFixed(),infeasible:q.infeasible,status:q.status,assumptions:q.assumptions as Record<string,string|number|boolean|null>,paymentMilestones:q.paymentMilestones as {date:string;amount:string;currency:string;kind:'FORECAST'|'APPROVED'|'COMMITTED'}[]}))});
 }
 async planningRuns(){
  const rows=await this.db.client.planningRun.findMany({include:{_count:{select:{projections:true,recommendations:true}},recommendations:{select:{infeasible:true}}},orderBy:{createdAt:'desc'},take:50});
  return planningRunListSchema.parse(rows.map(r=>({id:r.id,createdAt:r.createdAt.toISOString(),cutoff:r.cutoff.toISOString(),fromAt:r.fromAt.toISOString(),toAt:r.toAt.toISOString(),bucket:r.bucket,demandPlanId:r.demandPlanId,projectionCount:r._count.projections,recommendationCount:r._count.recommendations,pastDueCount:r.recommendations.filter(q=>q.infeasible).length})));
 }
 async planningRun(id:string){return this.planningRunView(id);}

 private async ensureWorkCenters(tx:OrderTx){
  const count=await tx.workCenter.count();
  if(count>0)return tx.workCenter.findMany({where:{active:true},include:{unit:true},orderBy:{code:'asc'}});
  const kg=await tx.unit.findFirst({where:{code:'kg'}});if(!kg)throw new ConflictException('Configure a kg stock unit before creating production capacity');
  await tx.workCenter.createMany({data:[
   {code:'WC-MIX-01',name:'Mixing / formulation',active:true,capacityPerDay:'5000',unitId:kg.id,maintenance:json({plannedDowntime:[]}),shifts:json({timezone:'Africa/Nairobi',morning:'06:00-14:00',afternoon:'14:00-22:00'})},
   {code:'WC-PACK-01',name:'Packaging',active:true,capacityPerDay:'6000',unitId:kg.id,maintenance:json({plannedDowntime:[]}),shifts:json({timezone:'Africa/Nairobi',morning:'06:00-14:00',afternoon:'14:00-22:00'})},
  ]});
  return tx.workCenter.findMany({where:{active:true},include:{unit:true},orderBy:{code:'asc'}});
 }
 async productionPlans(){
  const rows=await this.db.client.productionPlan.findMany({include:{_count:{select:{plannedBatches:true}}},orderBy:{createdAt:'desc'},take:50});
  return productionPlanListSchema.parse(rows.map(p=>({id:p.id,reference:p.reference,status:p.status,version:p.version,fromAt:p.fromAt.toISOString(),toAt:p.toAt.toISOString(),reason:p.reason,approvedAt:p.approvedAt?.toISOString()??null,batchCount:p._count.plannedBatches})));
 }
 private async productionPlanView(id:string){
  const p=await this.db.client.productionPlan.findUnique({where:{id},include:{plannedBatches:{include:{product:true,unit:true,workCenter:true},orderBy:[{plannedStartAt:'asc'},{id:'asc'}]}}});
  if(!p)throw new NotFoundException('Production plan not found');
  return productionPlanViewSchema.parse({id:p.id,reference:p.reference,status:p.status,version:p.version,fromAt:p.fromAt.toISOString(),toAt:p.toAt.toISOString(),reason:p.reason,approvedAt:p.approvedAt?.toISOString()??null,exceptions:p.exceptions,batches:p.plannedBatches.map(b=>({id:b.id,orderItemId:b.orderItemId,product:named(b.product),unit:named(b.unit),workCenter:named(b.workCenter),plannedQuantity:b.plannedQuantity.toFixed(),plannedStartAt:b.plannedStartAt.toISOString(),plannedEndAt:b.plannedEndAt.toISOString(),actualStartAt:b.actualStartAt?.toISOString()??null,actualEndAt:b.actualEndAt?.toISOString()??null,actualQuantity:b.actualQuantity.toFixed(),status:b.status,delayReason:b.delayReason,responsibility:b.responsibility,trace:b.trace}))});
 }
 async createProductionPlan(input:ProductionPlanInput,actor:SessionUser){
  const id=await orderRequest(this.db.client,input.idempotencyKey,actor,'PRODUCTION_PLAN_CREATED',input,async(tx,hash)=>{
   const fromAt=new Date(input.from+'T00:00:00+03:00'),toAt=new Date(input.to+'T00:00:00+03:00');
   const plan= input.demandPlanId ?await tx.demandPlan.findUnique({where:{id:input.demandPlanId},include:{lines:{include:{product:true,unit:true},orderBy:[{needAt:'asc'}]}}}) :await tx.demandPlan.findFirst({where:{fromAt:{lte:fromAt},toAt:{gte:toAt}},include:{lines:{include:{product:true,unit:true},orderBy:[{needAt:'asc'}]}},orderBy:{createdAt:'desc'}});
   if(!plan)throw new BadRequestException('A saved demand plan covering the horizon is required');
   const centers=await this.ensureWorkCenters(tx);
   const existing=await tx.plannedBatch.findMany({where:{plan:{status:'APPROVED'},workCenterId:{in:centers.map(c=>c.id)},plannedStartAt:{lt:toAt},plannedEndAt:{gt:fromAt}}});
   const maintenance=await tx.maintenanceWorkOrder.findMany({where:{status:{in:['SCHEDULED','IN_PROGRESS','ON_HOLD']},scheduledStartAt:{lt:toAt},scheduledEndAt:{gt:fromAt},equipment:{workCenterId:{in:centers.map(c=>c.id)}}},include:{equipment:{select:{workCenterId:true}}}});
   const batches:Array<{orderItemId:string|null;productId:string;unitId:string;workCenterId:string;plannedQuantity:string;plannedStartAt:Date;plannedEndAt:Date;actualQuantity:string;status:string;delayReason:string|null;responsibility:string;trace:ReturnType<typeof json>}>=[];
   const exceptions:{code:string;severity:'INFO'|'WARNING'|'CRITICAL';message:string;entityId:string|null}[]=[];
   let cursor=new Date(fromAt);
   for(const line of plan.lines){
    if(line.needAt<fromAt||line.needAt>=toAt)continue;
    const center=line.product.category==='LAMINATION'||line.product.category==='WOOD'||line.product.category==='PET'?centers.find(c=>c.code==='WC-MIX-01')??centers[0]! :centers[0]!;
    const capacity=new D(center.capacityPerDay);
    const qty=new D(line.quantity);
    const days=qty.gt(0)?qty.div(capacity).toDecimalPlaces(0,D.ROUND_CEIL):new D(1);
    const duration=Math.max(1,days.toNumber());
    let start=new Date(line.needAt.getTime()-duration*86400000);
    if(start<fromAt)start=new Date(cursor);
    let end=new Date(start.getTime()+duration*86400000);
    if(end>line.needAt)end=new Date(line.needAt);
    if(end<=start)end=new Date(start.getTime()+86400000);
    const overlap:boolean=existing.some(e=>e.workCenterId===center.id&&start<e.plannedEndAt&&end>e.plannedStartAt)||maintenance.some(e=>e.equipment.workCenterId===center.id&&start<e.scheduledEndAt&&end>e.scheduledStartAt)||batches.some(e=>e.workCenterId===center.id&&start<e.plannedEndAt&&end>e.plannedStartAt);
    if(overlap){
     start=new Date(Math.max(start.getTime(),cursor.getTime()+batches.length*86400000));
     end=new Date(start.getTime()+duration*86400000);
     exceptions.push({code:'CAPACITY_CONFLICT',severity:'WARNING',message:`Overlapping demand rescheduled for ${line.product.name}`,entityId:line.id});
    }
    batches.push({orderItemId:line.orderItemId,productId:line.productId,unitId:line.unitId,workCenterId:center.id,plannedQuantity:qty.toFixed(),plannedStartAt:start,plannedEndAt:end,actualQuantity:'0',status:overlap?'RESCHEDULED':'DRAFT',delayReason:line.needAt.getTime()<Date.now()?'Past-due demand':null,responsibility:'Production',trace:json({demandPlanLineId:line.id,source:line.source,forecast:line.source==='FORECAST',bomAuthorized:'Require approved BOM before execution'})});
    cursor=new Date(end);
   }
   if(batches.length===0)throw new BadRequestException('No demand in the planning horizon');
   const created=await tx.productionPlan.create({data:{reference:'PP-'+input.idempotencyKey,idempotencyKey:input.idempotencyKey,status:'DRAFT',version:0,fromAt,toAt,demandPlanId:plan.id,actorId:actor.id,reason:input.reason,exceptions:json(exceptions),plannedBatches:{create:batches.map(b=>({...b,trace: b.trace}))}}});
   await tx.auditEntry.create({data:{actorId:actor.id,action:'PRODUCTION_PLAN_CREATED',entityType:'ProductionPlan',entityId:created.id,reason:input.reason,priorState:json({}),currentState:json({reference:created.reference,status:'DRAFT',batchCount:batches.length})}});
   await this.events.publishWorkflow(tx,{id:created.id,entityType:'ProductionPlan',actorId:actor.id,key:input.idempotencyKey,requestHash:hash,action:'PRODUCTION_PLAN_CREATED',reason:input.reason,roles:['PRODUCTION','GENERAL_MANAGER'],link:'/planning'});
   return created.id;
  },'RepeatableRead');
  return this.productionPlanView(id);
 }
 async approveProductionPlan(id:string,input:{idempotencyKey:string;reason:string},actor:SessionUser){
  await orderRequest(this.db.client,input.idempotencyKey,actor,'PRODUCTION_PLAN_APPROVED',input,async(tx,hash)=>{
   if(!actor.roles.includes('PRODUCTION'))throw new ConflictException('Only PRODUCTION may approve a production plan');
   await tx.$queryRaw`SELECT id FROM "ProductionPlan" WHERE id=${id}::uuid FOR UPDATE`;
   const p=await tx.productionPlan.findUnique({where:{id},include:{plannedBatches:true}});
   if(!p)throw new NotFoundException('Production plan not found');
   if(p.status==='APPROVED')throw new ConflictException('Production plan is already approved');
   if(p.status!=='DRAFT')throw new ConflictException('Only draft plans can be approved');
   if(p.actorId===actor.id)throw new ConflictException('Production plan approval requires a named approver independent of its author');
   for(const batch of p.plannedBatches){
    const conflict=await tx.plannedBatch.findMany({where:{plan:{status:'APPROVED'},workCenterId:batch.workCenterId,plannedStartAt:{lt:batch.plannedEndAt},plannedEndAt:{gt:batch.plannedStartAt}}});
    if(conflict.length)throw new ConflictException('Committed work-center overlap blocks plan approval');
    const maintenanceConflict=await tx.maintenanceWorkOrder.findMany({where:{status:{in:['SCHEDULED','IN_PROGRESS','ON_HOLD']},scheduledStartAt:{lt:batch.plannedEndAt},scheduledEndAt:{gt:batch.plannedStartAt},equipment:{workCenterId:batch.workCenterId}}});
    if(maintenanceConflict.length)throw new ConflictException('Scheduled maintenance downtime blocks production-plan approval');
   }
   await tx.productionPlan.update({where:{id},data:{status:'APPROVED',approvedById:actor.id,approvedAt:new Date(),version:{increment:1}}});
   await tx.plannedBatch.updateMany({where:{planId:id},data:{status:'APPROVED'}});
   await tx.auditEntry.create({data:{actorId:actor.id,action:'PRODUCTION_PLAN_APPROVED',entityType:'ProductionPlan',entityId:id,reason:input.reason,priorState:json({status:'DRAFT'}),currentState:json({status:'APPROVED',approvedById:actor.id})}});
   await this.events.publishWorkflow(tx,{id,entityType:'ProductionPlan',actorId:actor.id,key:input.idempotencyKey,requestHash:hash,action:'PRODUCTION_PLAN_APPROVED',reason:input.reason,roles:['PRODUCTION','GENERAL_MANAGER'],link:'/planning'});
   return id;
  });
  return this.productionPlanView(id);
 }
 async productionPlan(id:string){return this.productionPlanView(id);}
}


