import { Inject,Injectable,Logger,NotFoundException,OnApplicationBootstrap,OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { notificationCenterSchema,notificationSourceSchema,orderNotificationsSchema,permissionsForRoles,type NotificationQuery,type SessionUser,type Role } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { Prisma,type OutboxEvent,type OrderAction } from '../generated/prisma/client.js';
import type { OrderTx } from './transaction.js';
import { notificationPolicies,notificationPolicy } from './notification-policy.js';
export const orderEvents={CONFIRM:'ORDER_CONFIRMED',ACCEPT:'ORDER_ACCEPTED',REQUEST_CLARIFICATION:'ORDER_CLARIFICATION_REQUESTED',RESPOND_CLARIFICATION:'ORDER_CLARIFICATION_RESPONDED'} as const;
type Payload={orderId?:string;roles?:Role[];recipientId?:string;reference?:string;title?:string;link?:string;message?:string;escalation?:boolean;originalNotificationId?:string};
export function visibleNotificationWhere(actor:SessionUser):Prisma.NotificationWhereInput {
 const types=Object.keys(notificationPolicies).filter(type=>notificationPolicy(type)!.permissions.some(p=>actor.permissions.includes(p)));
 // Re-check roles as well as module permission after a recipient changes department.
 return {recipientId:actor.id,event:{eventType:{in:types},OR:[...actor.roles.map(role=>({payload:{path:['roles'],array_contains:[role]}})),{payload:{path:['recipientId'],equals:actor.id}}]}};
}
@Injectable()
export class OrderNotifications implements OnApplicationBootstrap,OnModuleDestroy {
 private timer:ReturnType<typeof setInterval>|undefined;
 private running=false;
 private readonly logger=new Logger(OrderNotifications.name);
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService,@Inject(ConfigService) private readonly config:ConfigService){}
 async onApplicationBootstrap(){if(this.config.get<string>('NODE_ENV')==='test')return;const tick=()=>this.tick().catch(()=>this.logger.error('Notification worker failed; persisted events retained'));await tick();this.timer=setInterval(()=>{void tick();},30000);this.timer.unref();}
 onModuleDestroy(){if(this.timer)clearInterval(this.timer);}
 private async tick(){await this.retryOnce();await this.escalateOnce();await this.scanOnce();}
 async publish(tx:OrderTx,input:{orderId:string;transitionId:string;reference:string;action:OrderAction;actorId:string;key:string;requestHash:string;version:number}){
  await this.create(tx,{eventType:orderEvents[input.action],entityType:'SalesOrder',entityId:input.orderId,actorId:input.actorId,deduplicationKey:'orders:'+input.key,payload:{orderId:input.orderId,transitionId:input.transitionId,version:input.version,reference:input.reference,link:'/orders/'+input.orderId,requestHash:input.requestHash}});
 }
 async publishMaterial(tx:OrderTx,input:{id:string;actorId:string;key:string;requestHash:string;action:string;reason:string}){
  await this.publishWorkflow(tx,{...input,entityType:'MaterialRequest',roles:[],link:'/materials/requests/'+input.id});
 }
 async publishWorkflow(tx:OrderTx,input:{id:string;entityType:string;actorId:string;key:string;requestHash:string;action:string;reason:string;roles:Role[];link:string}){
  await this.create(tx,{eventType:input.action,entityType:input.entityType,entityId:input.id,actorId:input.actorId,deduplicationKey:'orders:'+input.key,payload:{reference:input.id,link:input.entityType==='ProductionPlan'?'/planning?planId='+input.id:input.entityType==='PlanningRun'?'/planning?runId='+input.id:input.link,message:input.reason,requestHash:input.requestHash}});
 }
 private async create(tx:OrderTx,input:Prisma.OutboxEventUncheckedCreateInput){
  const policy=notificationPolicy(input.eventType);if(!policy)throw new Error('Missing notification policy: '+input.eventType);
  const data=input.payload as Prisma.InputJsonObject;
  const event=await tx.outboxEvent.create({data:{...input,payload:{...data,roles:policy.roles,title:input.eventType.replaceAll('_',' ')}}});
  await this.deliver(tx,event);
 }
 async alert(tx:OrderTx,type:string,id:string,entityType:string,link:string,message:string,key:string){
  const deduplicationKey='alert:'+type+':'+key;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${deduplicationKey},0))::text`;
  if(await tx.outboxEvent.findUnique({where:{deduplicationKey}}))return;
  await this.create(tx,{eventType:type,entityId:id,entityType,deduplicationKey,payload:{link,message,reference:id}});
 }
 async reportReady(tx:OrderTx,input:{reportRunId:string;ownerId:string;link:string;title:string}){
  // Internal producer hook for Prompt 18; owner authorization is rechecked at delivery.
  if(input.link!=='/reports/runs/'+input.reportRunId)throw new Error('A local report source link is required');
  const deduplicationKey='report-ready:'+input.reportRunId+':'+input.ownerId;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${deduplicationKey},0))::text`;
  if(await tx.outboxEvent.findUnique({where:{deduplicationKey}}))return;
  await this.create(tx,{eventType:'REPORT_READY',entityType:'ReportRun',entityId:input.reportRunId,deduplicationKey,payload:{recipientId:input.ownerId,link:input.link,reference:input.title}});
 }
 private async deliver(tx:OrderTx,event:OutboxEvent){
  const policy=notificationPolicy(event.eventType);if(!policy)throw new Error('Unknown notification event');
  const payload=event.payload as Payload;
  const roles=payload.roles??policy.roles;
  // REPORT_READY must be addressed to the authorized report owner by the report producer.
  if(!roles.length&&!payload.recipientId)throw new Error('An authorized recipient is required');
  const recipients=await tx.user.findMany({where:{active:true,...(this.config.get<string>('NODE_ENV')==='production'?{developmentOnly:false}:{}),...(payload.recipientId?{id:payload.recipientId}:{roleAssignment_user:{some:{role:{in:roles},revokedAt:null}}})},include:{roleAssignment_user:{where:{revokedAt:null}},notificationPreference:true}});
  const eligible=recipients.filter(u=>policy.permissions.some(p=>permissionsForRoles(u.roleAssignment_user.map(r=>r.role)).includes(p)));
  const covered=new Set(eligible.flatMap(u=>u.roleAssignment_user.map(r=>r.role)));
  const missing=roles.filter(r=>!covered.has(r));
  const now=new Date();
  await tx.notification.createMany({data:eligible.filter(u=>policy.priority!=='NORMAL'||!u.notificationPreference?.mutedDepartments.includes(policy.department)).map(u=>({eventId:event.id,recipientId:u.id,title:(payload.escalation?'Overdue acknowledgement: ':'')+(payload.title??event.eventType.replaceAll('_',' '))+' / '+(payload.reference??event.entityId),message:payload.message??'Review the linked business record.',link:payload.link?.startsWith('/planning')&&!permissionsForRoles(u.roleAssignment_user.map(r=>r.role)).includes('planning.read')?'/notifications?sourceId='+event.entityId:payload.link??'/orders/'+payload.orderId,priority:payload.escalation?'CRITICAL':policy.priority,department:policy.department,acknowledgementDueAt:!payload.escalation&&policy.acknowledgeHours?new Date(event.createdAt.getTime()+policy.acknowledgeHours*3600000):null,deduplicationKey:`order-event:${event.id}:${u.id}`})),skipDuplicates:true});
  const waiting=missing.length>0||!!payload.recipientId&&!eligible.length;
  await tx.outboxEvent.update({where:{id:event.id},data:{attempts:{increment:1},status:waiting?'PENDING':'DELIVERED',availableAt:new Date(now.getTime()+30000),deliveredAt:waiting?null:now,lastError:waiting?'Awaiting active authorized recipients for: '+(missing.join(', ')||'report owner'):null}});
 }
 async retryOnce(){
  if(this.running)return 0;this.running=true;let processed=0;
  try{for(let i=0;i<20;i++){
   let eventId:string|undefined;
   try{const did=await this.database.client.$transaction(async tx=>{
    const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "OutboxEvent" WHERE "eventType" IN (${Prisma.join(Object.keys(notificationPolicies))}) AND status IN ('PENDING','FAILED') AND "availableAt"<=now() ORDER BY "createdAt",id LIMIT 1 FOR UPDATE SKIP LOCKED`;
    if(!rows[0])return false;eventId=rows[0].id;await this.deliver(tx,await tx.outboxEvent.findUniqueOrThrow({where:{id:eventId}}));return true;
   },{timeout:15000});if(!did)break;processed++;}
   catch{if(eventId)await this.database.client.outboxEvent.updateMany({where:{id:eventId,status:{not:'DELIVERED'}},data:{status:'FAILED',attempts:{increment:1},availableAt:new Date(Date.now()+30000),lastError:'Notification delivery failed; event retained for retry'}});this.logger.error('Notification delivery failed; event retained for retry');break;}
  }return processed;}finally{this.running=false;}
 }
 async center(actor:SessionUser,q:NotificationQuery){
  const scope:Prisma.NotificationWhereInput={AND:[visibleNotificationWhere(actor),...(q.sourceId?[{event:{entityId:q.sourceId}}]:[])]};
  const where:Prisma.NotificationWhereInput={AND:[scope,{...(q.status==='UNREAD'?{readAt:null}:{}),...(q.status==='UNACKNOWLEDGED'?{acknowledgedAt:null,acknowledgementDueAt:{not:null}}:{}),...(q.status==='ESCALATED'?{escalatedAt:{not:null}}:{}),...(q.priority?{priority:q.priority}:{}),...(q.department?{department:q.department}:{}),...(q.search?{OR:[{title:{contains:q.search,mode:'insensitive'}},{message:{contains:q.search,mode:'insensitive'}}]}:{})}]};
  const [rows,total,unreadCount]=await this.database.client.$transaction([this.database.client.notification.findMany({where,include:{event:true,activities:{orderBy:{createdAt:'asc'}}},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(q.page-1)*20,take:20}),this.database.client.notification.count({where}),this.database.client.notification.count({where:{AND:[scope,{readAt:null}]}})]);
  return notificationCenterSchema.parse({items:rows.map(n=>({...n,eventType:n.event.eventType,department:notificationPolicy(n.event.eventType)!.department,createdAt:n.createdAt.toISOString(),readAt:n.readAt?.toISOString()??null,acknowledgedAt:n.acknowledgedAt?.toISOString()??null,acknowledgementDueAt:n.acknowledgementDueAt?.toISOString()??null,escalatedAt:n.escalatedAt?.toISOString()??null,activity:n.activities.map(a=>({action:a.action,createdAt:a.createdAt.toISOString()}))})),total,unreadCount,hasMore:q.page*20<total});
 }
 async list(actor:SessionUser){const data=await this.center(actor,{search:'',status:'ALL',page:1});return orderNotificationsSchema.parse({items:data.items.map(n=>({id:n.id,title:n.title,message:n.message,link:n.link,createdAt:n.createdAt,readAt:n.readAt})),unreadCount:data.unreadCount,hasMore:data.hasMore});}
 async source(id:string,actor:SessionUser){
  return this.database.client.$transaction(async tx=>{
   const n=await tx.notification.findFirst({where:{AND:[{id},visibleNotificationWhere(actor)]},include:{event:true}});if(!n)throw new NotFoundException('Notification not found');
   // These are narrow, recipient-authorized snapshot fields; no finance budgets or prices.
   if(n.event.entityType==='PurchaseRecommendation'){
    const r=await tx.purchaseRecommendation.findUniqueOrThrow({where:{id:n.event.entityId},include:{material:true,unit:true}});
    return notificationSourceSchema.parse({reference:r.id,fields:[{label:'Material',value:r.material.name},{label:'Quantity',value:r.quantity.toFixed()+' '+r.unit.code},{label:'Required at',value:r.needAt.toISOString()},{label:'Latest purchase date',value:r.latestOrderAt.toISOString()},{label:'Planning snapshot',value:r.runId}]});
   }
   if(n.event.entityType==='PlanningProjection'){
    const p=await tx.planningProjection.findUniqueOrThrow({where:{id:n.event.entityId},include:{material:true,unit:true}});
    return notificationSourceSchema.parse({reference:p.id,fields:[{label:'Material',value:p.material.name},{label:'Period start',value:p.periodStart.toISOString()},{label:'Period end',value:p.periodEnd.toISOString()},{label:'Shortage',value:p.shortage.toFixed()+' '+p.unit.code},{label:'Safety stock',value:p.safetyStock.toFixed()+' '+p.unit.code},{label:'Planning snapshot',value:p.runId}]});
   }
   throw new NotFoundException('Open the linked business record for source details');
  });
 }
 async read(id:string,actor:SessionUser){await this.change(id,actor,'READ');}
 async acknowledge(id:string,actor:SessionUser){await this.change(id,actor,'ACKNOWLEDGED');}
 private async change(id:string,actor:SessionUser,action:'READ'|'ACKNOWLEDGED'){
  await this.database.client.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM "Notification" WHERE id=${id}::uuid FOR UPDATE`;
   const n=await tx.notification.findFirst({where:{AND:[{id},visibleNotificationWhere(actor)]}});if(!n)throw new NotFoundException('Notification not found');
   if(action==='READ'?n.readAt:n.acknowledgedAt)return;
   const now=new Date();await tx.notification.update({where:{id},data:action==='READ'?{readAt:now}:{readAt:n.readAt??now,acknowledgedAt:now}});
   await tx.notificationActivity.create({data:{notificationId:id,actorId:actor.id,action}});
  });
 }
 async preferences(actor:SessionUser){return {mutedDepartments:(await this.database.client.notificationPreference.findUnique({where:{userId:actor.id}}))?.mutedDepartments??[]};}
 async savePreferences(actor:SessionUser,mutedDepartments:string[]){await this.database.client.$transaction(async tx=>{const prior=await tx.notificationPreference.findUnique({where:{userId:actor.id}});await tx.notificationPreference.upsert({where:{userId:actor.id},create:{userId:actor.id,mutedDepartments},update:{mutedDepartments}});await tx.auditEntry.create({data:{actorId:actor.id,entityType:'NotificationPreference',entityId:actor.id,action:'NOTIFICATION_PREFERENCES_CHANGED',reason:'User updated normal-priority in-app preferences',priorState:{mutedDepartments:prior?.mutedDepartments??[]},currentState:{mutedDepartments}}});});return this.preferences(actor);}
 async escalateOnce(){
  let count=0;
  for(let i=0;i<20;i++){
   const changed=await this.database.client.$transaction(async tx=>{
    const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Notification" WHERE "acknowledgedAt" IS NULL AND "escalatedAt" IS NULL AND "acknowledgementDueAt"<=now() ORDER BY "acknowledgementDueAt",id LIMIT 1 FOR UPDATE SKIP LOCKED`;
    if(!rows[0])return false;
    const n=await tx.notification.findUniqueOrThrow({where:{id:rows[0].id},include:{event:true}}),policy=notificationPolicy(n.event.eventType);
    if(!policy)throw new Error('Missing escalation policy');
    const original=n.event.payload as Payload;
    const payload={roles:policy.escalateTo,reference:n.id,title:original.title??n.event.eventType,link:n.link,message:'Acknowledgement overdue. Review the source record and coordinate with the assigned department.',escalation:true,originalNotificationId:n.id};
    const event=await tx.outboxEvent.create({data:{eventType:n.event.eventType,entityType:n.event.entityType,entityId:n.event.entityId,deduplicationKey:'notification-escalation:'+n.id,payload}});
    await this.deliver(tx,event);
    await tx.notification.update({where:{id:n.id},data:{escalatedAt:new Date()}});
    await tx.notificationActivity.create({data:{notificationId:n.id,action:'ESCALATED'}});return true;
   },{timeout:15000});if(!changed)break;count++;
  }return count;
 }
 async scanOnce(){
  // Snapshot alerts retain the planning run/plan identity. No forecast authorizes purchasing.
  await this.database.client.$transaction(async tx=>{
   await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('notification-alert-scan',0))::text`;
   const latest=await tx.planningRun.findFirst({orderBy:{createdAt:'desc'},include:{recommendations:{where:{status:'PROPOSED',latestOrderAt:{lte:new Date(Date.now()+7*86400000)}}},projections:{where:{shortage:{gt:0}}}}});
   const emit=async(type:string,id:string,entityType:string,link:string,message:string)=>{const key='alert:'+type+':'+id;if(await tx.outboxEvent.findUnique({where:{deduplicationKey:key}}))return;await this.create(tx,{eventType:type,entityId:id,entityType,deduplicationKey:key,payload:{link,message,reference:id}});};
   if(latest){for(const r of latest.recommendations)await emit('PURCHASE_DEADLINE',r.id,'PurchaseRecommendation','/planning?runId='+latest.id,'Purchase recommendation placement deadline: '+r.latestOrderAt.toISOString()+'. Finance approval is required before commitment.');for(const p of latest.projections)await emit('PROJECTED_SHORTAGE',p.id,'PlanningProjection','/planning?runId='+latest.id,'Projected material balance is below the planned safety requirement. Review the planning snapshot.');}
   const late=await tx.purchaseRequest.findMany({where:{workflowManaged:true,purchaseReference:{not:null},status:{in:['APPROVED','PARTIALLY_RECEIVED']},purchaseRequestLine_request:{some:{needAt:{lt:new Date()},material:{imported:true}}}},include:{purchaseRequestLine_request:{include:{material:true,goodsReceiptLine_purchaseLine:true}}},orderBy:{createdAt:'asc'},take:100});
   for(const p of late)if(p.purchaseRequestLine_request.some(l=>l.material.imported&&l.needAt<new Date()&&l.quantity.gt(l.goodsReceiptLine_purchaseLine.reduce((sum,r)=>sum.plus(r.quantity),new Prisma.Decimal(0)))))await emit('IMPORT_DELAY',p.id,'PurchaseRequest','/procurement/requests/'+p.id,'Required imported-material receipt date has passed with quantity outstanding; verify supplier/import progress.');
   const plans=await tx.productionPlan.findMany({where:{status:{in:['DRAFT','APPROVED']}},orderBy:{createdAt:'desc'},take:100});
   for(const p of plans){const exceptions=p.exceptions as {code:string}[];if(Array.isArray(exceptions)&&exceptions.some(e=>e.code==='CAPACITY_CONFLICT'))await emit('CAPACITY_CONFLICT',p.id,'ProductionPlan','/planning?planId='+p.id,'Production plan contains a capacity conflict. Review the saved exceptions.');}
   const orders=await tx.salesOrder.findMany({where:{status:{in:['CONFIRMED','ACCEPTED','IN_PRODUCTION','PARTIALLY_SHIPPED']},deliveryDueAt:{lt:new Date(Date.now()+3*86400000)}},orderBy:{deliveryDueAt:'asc'},take:100});
   for(const o of orders)await emit('DELIVERY_RISK',o.id,'SalesOrder','/orders/'+o.id,'Open order is due within three days or overdue. Review production and dispatch readiness.');
  },{timeout:15000});
 }
}
