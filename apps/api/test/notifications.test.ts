import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { notificationQuerySchema,permissionsForRoles,type Role,type SessionUser } from '@yascai/shared';
import { OrderNotifications,visibleNotificationWhere } from '../src/orders/notifications.js';
import { notificationPolicies,notificationPolicy } from '../src/orders/notification-policy.js';
import type { DatabaseService } from '../src/database.service.js';
import type { OrderTx } from '../src/orders/transaction.js';
import { Prisma } from '../src/generated/prisma/client.js';
function actor(roles:Role[]):SessionUser{return {id:randomUUID(),displayName:'DEMO/UNAPPROVED',email:'demo@example.invalid',developmentOnly:true,roles,permissions:permissionsForRoles(roles)};}
type Row={id:string;eventType:string;createdAt:Date;payload:object;status?:string;entityId:string};
function harness(roles:Role[],mutedDepartments:string[]=[]){
 const user=actor(roles),events:Row[]=[],notifications:Record<string,unknown>[]=[],updates:Record<string,unknown>[]=[];
 let fail=false;
 const tx={outboxEvent:{
  create:async({data}:{data:Row})=>{const e={...data,id:randomUUID(),createdAt:new Date()};events.push(e);return e;},
  findUnique:async({where}:{where:{deduplicationKey:string}})=>events.find(e=>(e as Row&{deduplicationKey:string}).deduplicationKey===where.deduplicationKey),
  findUniqueOrThrow:async()=>events[0],
  update:async({data}:{data:Record<string,unknown>})=>{updates.push(data);return data;},
  updateMany:async({data}:{data:Record<string,unknown>})=>{updates.push(data);return {count:1};},
 },user:{findMany:async()=>[{...user,roleAssignment_user:roles.map(role=>({role})),notificationPreference:{mutedDepartments}}]},
 notification:{createMany:async({data}:{data:Record<string,unknown>[]})=>{if(fail)throw new Error('DEMO/UNAPPROVED injected failure');for(const n of data)if(!notifications.some(old=>old.deduplicationKey===n.deduplicationKey))notifications.push(n);return {count:data.length};}},
 $queryRaw:async()=>events[0]?[{id:events[0].id}]:[],
 };
 const client={...tx,$transaction:async(run:(tx:unknown)=>Promise<unknown>)=>run(tx)};
 const service=new OrderNotifications({client} as unknown as DatabaseService,new ConfigService({NODE_ENV:'test'}));
 return {service,tx:tx as unknown as OrderTx,user,events,notifications,updates,setFail:(v:boolean)=>{fail=v;}};
}
test('critical event policy covers QC failure, approvals, stock, planning and shipment without admin escalation',()=>{
 for(const name of ['ORDER_CONFIRMED','MATERIAL_SHORTAGE','PURCHASE_REQUESTED','QC_FAILED','FINAL_QC_FAILED','QA_APPROVED','FINISHED_STORE_RECEIVED','SHIPMENT_CONFIRMED','FORECAST_CHANGED','PRODUCTION_PLAN_CREATED','PURCHASE_DEADLINE','IMPORT_DELAY','PROJECTED_SHORTAGE','CAPACITY_CONFLICT','REPORT_READY'])assert.ok(notificationPolicy(name),name);
 for(const policy of Object.values(notificationPolicies)){assert.ok(policy.permissions.length);if(policy.acknowledgeHours){assert.ok(policy.escalateTo.includes('GENERAL_MANAGER'));assert.ok(!policy.escalateTo.includes('ADMIN'));}}
 assert.equal(notificationPolicy('QC_FAILED')!.priority,'CRITICAL');assert.equal(notificationPolicy('UNKNOWN'),undefined);
});
test('delivery deduplicates multi-role recipients and retains missing department delivery for retry',async()=>{
 const h=harness(['FINANCE','STORE']);
 await h.service.publish(h.tx,{orderId:randomUUID(),transitionId:randomUUID(),reference:'DEMO/UNAPPROVED',action:'CONFIRM',actorId:h.user.id,key:randomUUID(),requestHash:'demo',version:1});
 assert.equal(h.notifications.length,1);assert.equal(h.updates[0]!.status,'PENDING');assert.match(String(h.updates[0]!.lastError),/PRODUCTION/);
 await h.service.retryOnce();assert.equal(h.notifications.length,1);
 assert.equal(h.notifications[0]!.priority,'HIGH');assert.ok(h.notifications[0]!.acknowledgementDueAt instanceof Date);
});
test('normal preferences mute notices but cannot suppress critical QC alerts',async()=>{
 const h=harness(['PRODUCTION'],['QC']);
 const input={id:randomUUID(),entityType:'ProductionBatch',actorId:h.user.id,key:randomUUID(),requestHash:'demo',reason:'DEMO/UNAPPROVED',roles:[] as Role[],link:'/manufacturing'};
 await h.service.publishWorkflow(h.tx,{...input,action:'QC_PASSED'});assert.equal(h.notifications.length,0);
 await h.service.publishWorkflow(h.tx,{...input,key:randomUUID(),action:'QC_FAILED'});assert.equal(h.notifications.length,1);assert.equal(h.notifications[0]!.priority,'CRITICAL');
});
test('delivery failure marks the persisted event failed and a subsequent retry creates no duplicates',async()=>{
 const h=harness(['PRODUCTION']);await h.service.publishWorkflow(h.tx,{id:randomUUID(),entityType:'ProductionBatch',actorId:h.user.id,key:randomUUID(),requestHash:'demo',reason:'DEMO/UNAPPROVED',action:'QC_PASSED',roles:[],link:'/manufacturing'});
 h.setFail(true);await h.service.retryOnce();assert.ok(h.updates.some(u=>u.status==='FAILED'));
 h.setFail(false);await h.service.retryOnce();assert.equal(h.notifications.length,1);
});
test('recipient scope always pins user ID and checks current roles plus module permissions',()=>{
 const qc=actor(['QC_TECHNICIAN']),scope=visibleNotificationWhere(qc);assert.equal(scope.recipientId,qc.id);
 const serialized=JSON.stringify(scope);assert.ok(serialized.includes('QC_FAILED'));assert.ok(!serialized.includes('PURCHASE_REQUESTED'));assert.ok(serialized.includes('QC_TECHNICIAN'));
 assert.ok(!JSON.stringify(visibleNotificationWhere(actor([]))).includes('QC_FAILED'));
 assert.equal(notificationQuerySchema.safeParse({recipientId:randomUUID()}).success,false);assert.equal(notificationQuerySchema.safeParse({page:0}).success,false);
});
test('repeated alert detection persists one outbox event per source key',async()=>{
 const h=harness(['PROCUREMENT']);const id=randomUUID();for(let i=0;i<2;i++)await h.service.alert(h.tx,'MATERIAL_SHORTAGE',id,'MaterialRequest','/materials','DEMO/UNAPPROVED shortage',id+':10');assert.equal(h.events.length,1);assert.equal(h.notifications.length,1);
});
test('unknown event cannot silently commit an unsupported notification',async()=>{
 const h=harness(['PRODUCTION']);await assert.rejects(()=>h.service.publishWorkflow(h.tx,{id:randomUUID(),entityType:'ProductionBatch',actorId:h.user.id,key:randomUUID(),requestHash:'demo',reason:'DEMO/UNAPPROVED',action:'UNKNOWN_EVENT',roles:[],link:'/manufacturing'}),/Missing notification policy/);assert.equal(h.events.length,0);
});
test('acknowledgement is idempotent, marks read and records the recipient without changing business state',async()=>{
 const h=harness(['QA_MANAGER']);const id=randomUUID(),row={id,readAt:null as Date|null,acknowledgedAt:null as Date|null};let activities=0;
 const tx=h.tx as unknown as Record<string,unknown>;
 tx.$queryRaw=async()=>[{id}];
 tx.notification={findFirst:async({where}:{where:unknown})=>{assert.ok(JSON.stringify(where).includes(h.user.id));return row;},update:async({data}:{data:object})=>Object.assign(row,data)};
 tx.notificationActivity={create:async({data}:{data:{actorId:string;action:string}})=>{assert.equal(data.actorId,h.user.id);assert.equal(data.action,'ACKNOWLEDGED');activities++;}};
 await h.service.acknowledge(id,h.user);const first=row.acknowledgedAt;await h.service.acknowledge(id,h.user);assert.ok(row.readAt);assert.equal(row.acknowledgedAt,first);assert.equal(activities,1);assert.equal(h.events.length,0);
});
test('foreign or revoked recipients cannot read or acknowledge a notification',async()=>{
 const h=harness(['QC_TECHNICIAN']);const tx=h.tx as unknown as Record<string,unknown>;tx.$queryRaw=async()=>[];tx.notification={findFirst:async()=>null};
 await assert.rejects(()=>h.service.acknowledge(randomUUID(),h.user),/Notification not found/);await assert.rejects(()=>h.service.read(randomUUID(),h.user),/Notification not found/);
});
test('overdue escalation creates one linked durable event and append-only activity',async()=>{
 const h=harness(['GENERAL_MANAGER']);const id=randomUUID(),event={id:randomUUID(),eventType:'QC_FAILED',entityType:'ProductionBatch',entityId:randomUUID(),payload:{title:'QC FAILED'}};let escalated=false,activities=0;
 const tx=h.tx as unknown as Record<string,unknown>;tx.$queryRaw=async()=>escalated?[]:[{id}];
 tx.notification={...(tx.notification as object),findUniqueOrThrow:async()=>({id,event,link:'/qc'}),update:async()=>{escalated=true;}};
 tx.notificationActivity={create:async({data}:{data:{action:string}})=>{assert.equal(data.action,'ESCALATED');activities++;}};
 assert.equal(await h.service.escalateOnce(),1);assert.equal(await h.service.escalateOnce(),0);assert.equal(h.events.length,1);assert.equal(activities,1);assert.equal(h.notifications[0]!.priority,'CRITICAL');assert.equal(h.notifications[0]!.acknowledgementDueAt,null);
 assert.equal((h.events[0]!.payload as {originalNotificationId:string}).originalNotificationId,id);
});
test('all configured recipients have permission for their event and report-ready requires an owner',async()=>{
 for(const policy of Object.values(notificationPolicies))for(const role of policy.roles)assert.ok(policy.permissions.some(p=>permissionsForRoles([role]).includes(p)),role+' '+policy.department);
 const h=harness(['FINANCE']),runId=randomUUID();await h.service.reportReady(h.tx,{reportRunId:runId,ownerId:h.user.id,link:'/reports/runs/'+runId,title:'DEMO/UNAPPROVED report'});assert.equal(h.notifications.length,1);assert.equal(h.events[0]!.eventType,'REPORT_READY');await assert.rejects(()=>h.service.reportReady(h.tx,{reportRunId:randomUUID(),ownerId:h.user.id,link:'https://example.invalid',title:'DEMO/UNAPPROVED'}));
});
test('alert scans link persisted planning, outstanding import, capacity and delivery evidence and deduplicate repeats',async()=>{
 const h=harness(['PRODUCTION']),tx=h.tx as unknown as Record<string,unknown>;
 const recommendation=randomUUID(),projection=randomUUID(),purchase=randomUUID(),plan=randomUUID(),order=randomUUID();
 tx.planningRun={findFirst:async()=>({id:randomUUID(),recommendations:[{id:recommendation,latestOrderAt:new Date(0)}],projections:[{id:projection}]})};
 tx.purchaseRequest={findMany:async()=>[{id:purchase,purchaseRequestLine_request:[{material:{imported:true},needAt:new Date(0),quantity:new Prisma.Decimal('10.123456'),goodsReceiptLine_purchaseLine:[{quantity:new Prisma.Decimal('10.123455')}]}]}]};
 tx.productionPlan={findMany:async()=>[{id:plan,exceptions:[{code:'CAPACITY_CONFLICT'}]}]};
 tx.salesOrder={findMany:async()=>[{id:order}]};
 await h.service.scanOnce();assert.deepEqual(h.events.map(e=>e.eventType).sort(),['PURCHASE_DEADLINE','PROJECTED_SHORTAGE','IMPORT_DELAY','CAPACITY_CONFLICT','DELIVERY_RISK'].sort());
 assert.ok(h.events.some(e=>e.entityId===purchase));assert.ok(h.events.some(e=>e.entityId===order));await h.service.scanOnce();assert.equal(h.events.length,5);
});
test('legacy bell response preserves its strict contract when the center adds metadata',async()=>{
 const h=harness(['PRODUCTION']);const now=new Date().toISOString(),id=randomUUID();
 h.service.center=async()=>({items:[{id,title:'DEMO/UNAPPROVED',message:'QC hold',link:'/planning?runId='+id,createdAt:now,readAt:null,priority:'CRITICAL',department:'QC',eventType:'QC_FAILED',acknowledgedAt:null,acknowledgementDueAt:now,escalatedAt:null,activity:[]}],unreadCount:1,total:1,hasMore:false});
 assert.deepEqual(await h.service.list(h.user),{items:[{id,title:'DEMO/UNAPPROVED',message:'QC hold',link:'/planning?runId='+id,createdAt:now,readAt:null}],unreadCount:1,hasMore:false});
});
test('planning recipients without broad planning access get a private source link and a sanitized snapshot',async()=>{
 const h=harness(['STORE']),id=randomUUID(),runId=randomUUID();
 await h.service.alert(h.tx,'PROJECTED_SHORTAGE',id,'PlanningProjection','/planning?runId='+runId,'DEMO/UNAPPROVED projected shortage',id);
 assert.equal(h.notifications[0]!.link,'/notifications?sourceId='+id);
 const tx=h.tx as unknown as Record<string,unknown>;
 tx.notification={...(tx.notification as object),findFirst:async({where}:{where:unknown})=>{assert.ok(JSON.stringify(where).includes(h.user.id));return {event:{entityType:'PlanningProjection',entityId:id}};}};
 tx.planningProjection={findUniqueOrThrow:async()=>({id,runId,material:{name:'DEMO/UNAPPROVED starch',estimatedUnitCost:'CONFIDENTIAL'},unit:{code:'KG'},periodStart:new Date(0),periodEnd:new Date(86400000),shortage:new Prisma.Decimal('0.000001'),safetyStock:new Prisma.Decimal('10')})};
 const source=await h.service.source(randomUUID(),h.user);assert.ok(source.fields.some(f=>f.value==='0.000001 KG'));assert.ok(!JSON.stringify(source).includes('CONFIDENTIAL'));
 tx.notification={findFirst:async()=>null};await assert.rejects(()=>h.service.source(randomUUID(),h.user),/Notification not found/);
});
