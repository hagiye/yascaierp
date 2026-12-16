import { demoTenantOwnership } from './tenant-fixture.js';
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID,randomBytes } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { orderDetailSchema,orderListSchema,orderNotificationsSchema,type Role } from '@yascai/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { AuthModule } from '../../src/auth/auth.module.js';
import { tokenHash } from '../../src/auth/password.js';
import { validateEnvironment } from '../../src/config.js';
import { OrdersModule } from '../../src/orders/orders.module.js';
import { OrderNotifications } from '../../src/orders/notifications.js';

export async function verifyOrdersHttp(databaseUrl:string,prisma:PrismaClient){
 const origin='http://127.0.0.1:5173';class TestModule{}
 Module({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true,validate:env=>validateEnvironment({...env,NODE_ENV:'test',DATABASE_URL:databaseUrl,WEB_ORIGIN:origin})}),AuthModule,OrdersModule]})(TestModule);
 const app=await NestFactory.create(TestModule,{logger:false});app.setGlobalPrefix('api');await app.init();
 try{
  async function actor(name:string,roles:Role[]){const user=await prisma.user.create({data:{email:name+'@orders-demo.invalid',displayName:'DEMO/UNAPPROVED '+name,active:true,developmentOnly:true,companyMemberships:{create:demoTenantOwnership}}});for(const role of roles)await prisma.roleAssignment.create({data:{userId:user.id,role,grantedById:user.id}});const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await prisma.authSession.create({data:{userId:user.id,tokenHash:tokenHash(token),csrfToken:csrf,expiresAt:new Date(Date.now()+3600000)}});return {id:user.id,cookie:'yascai_session='+token,csrf};}
  const marketing=await actor('marketing',['MARKETING']),prod=await actor('production',['PRODUCTION']),finance=await actor('finance',['FINANCE']),store=await actor('store',['STORE']),admin=await actor('admin',['ADMIN']),qc=await actor('qc',['QC_TECHNICIAN']),dual=await actor('finance-store',['FINANCE','STORE']);
  const http=()=>request(app.getHttpServer());
  const post=(who:typeof prod,path:string,body:object)=>http().post('/api'+path).set('Cookie',who.cookie).set('Origin',origin).set('X-CSRF-Token',who.csrf).send(body);
  const get=(who:typeof prod,path:string)=>http().get('/api'+path).set('Cookie',who.cookie);
  const key=()=>randomUUID();let seq=0;const ref=()=>`DEMO-ORDER-${++seq}`;
  const customerInput={idempotencyKey:key(),code:'DEMO-ORDER-CUSTOMER',name:'DEMO/UNAPPROVED isolated customer'};
  await post(prod,'/customers',customerInput).expect(403);
  const customer=(await post(marketing,'/customers',customerInput).expect(201)).body as {id:string};await post(marketing,'/customers',customerInput).expect(201);
  await post(marketing,'/customers',{...customerInput,name:'Changed request'}).expect(409);
  const contractInput={idempotencyKey:key(),reference:'DEMO/UNAPPROVED contract',approvalEvidence:'DEMO/UNAPPROVED external approval fixture',externallyApproved:true,documentUrl:null};
  await post(marketing,`/customers/${customer.id}/contracts`,{...contractInput,externallyApproved:false}).expect(400);
  const contract=(await post(marketing,`/customers/${customer.id}/contracts`,contractInput).expect(201)).body as {id:string};
  const products=await prisma.product.findMany({where:{active:true},orderBy:{code:'asc'},take:2});assert.equal(products.length,2);
  const payload=()=>({idempotencyKey:key(),reference:ref(),customerId:customer.id,contractId:contract.id,deliveryDueAt:new Date(Date.now()+7*86400000).toISOString(),requirements:'DEMO/UNAPPROVED isolated requirements',items:products.map((p,i)=>({productId:p.id,unitId:p.unitId,quantity:i===0?'12.123456':'1.000001'}))});
  await http().get('/api/orders').expect(401);await get(qc,'/orders').expect(403);await get(admin,'/orders/inbox').expect(403);
  await post(prod,'/orders',payload()).expect(403);
  await http().post('/api/orders').set('Cookie',marketing.cookie).set('Origin',origin).send(payload()).expect(403);
  await post(marketing,'/orders',{...payload(),status:'ACCEPTED'}).expect(400);
  await post(marketing,'/orders',{...payload(),items:[{productId:products[0]!.id,unitId:products[0]!.unitId,quantity:0.1}]}).expect(400);
  await post(marketing,'/orders',{...payload(),items:[{productId:products[0]!.id,unitId:products[0]!.unitId,quantity:'0'}]}).expect(400);
  await post(marketing,'/orders',{...payload(),deliveryDueAt:'2000-01-01T00:00:00Z'}).expect(400);
  await post(marketing,'/orders',{...payload(),items:[{productId:products[0]!.id,unitId:key(),quantity:'1'}]}).expect(400);
  const unapproved=await prisma.contractReference.create({data:{customerId:customer.id,reference:'DEMO/UNAPPROVED unsigned'}});
  await post(marketing,'/orders',{...payload(),contractId:unapproved.id}).expect(400);
  const customer2=(await post(marketing,'/customers',{idempotencyKey:key(),code:'DEMO-ORDER-CUSTOMER-2',name:'DEMO/UNAPPROVED other customer'}).expect(201)).body as {id:string};
  const contract2=(await post(marketing,`/customers/${customer2.id}/contracts`,{...contractInput,idempotencyKey:key()}).expect(201)).body as {id:string};
  await post(marketing,'/orders',{...payload(),contractId:contract2.id}).expect(400);
  await prisma.product.update({where:{id:products[0]!.id},data:{active:false}});await post(marketing,'/orders',payload()).expect(400);await prisma.product.update({where:{id:products[0]!.id},data:{active:true}});
  const input=payload();const [a,b]=await Promise.all([post(marketing,'/orders',input),post(marketing,'/orders',input)]);assert.deepEqual([a.status,b.status],[201,201]);let order=orderDetailSchema.parse(a.body);assert.equal(order.id,orderDetailSchema.parse(b.body).id);assert.equal(order.items.length,2);assert.equal(order.items[0]!.quantity,'12.123456');assert.equal(order.status,'CONFIRMED');assert.equal(order.timeline.length,1);
  await post(marketing,'/orders',{...input,requirements:'Changed retry'}).expect(409);await post(marketing,'/orders',{...input,idempotencyKey:key()}).expect(409);
  assert.equal(await prisma.salesOrder.count({where:{reference:input.reference}}),1);
  const confirmedEvent=await prisma.outboxEvent.findUniqueOrThrow({where:{deduplicationKey:'orders:'+input.idempotencyKey}});assert.equal(confirmedEvent.status,'DELIVERED');
  const targets=await prisma.user.findMany({where:{active:true,roleAssignment_user:{some:{role:{in:['FINANCE','STORE','PRODUCTION']},revokedAt:null}}}});
  const notifications=await prisma.notification.findMany({where:{eventId:confirmedEvent.id}});assert.deepEqual(notifications.map(n=>n.recipientId).sort(),targets.map(u=>u.id).sort());assert.equal(notifications.filter(n=>n.recipientId===dual.id).length,1);assert.equal(notifications.some(n=>n.recipientId===admin.id),false);
  const personal=orderNotificationsSchema.parse((await get(finance,'/order-notifications').expect(200)).body);assert.equal(personal.items.some(n=>n.link==='/orders/'+order.id),true);const own=personal.items[0]!;
  await post(marketing,`/order-notifications/${own.id}/read`,{}).expect(404);await post(qc,`/order-notifications/${own.id}/read`,{}).expect(404);await get(finance,'/order-notifications?recipientId='+marketing.id).expect(400);
  await post(finance,`/order-notifications/${own.id}/read`,{}).expect(204);const readAt=(await prisma.notification.findUniqueOrThrow({where:{id:own.id}})).readAt;await post(finance,`/order-notifications/${own.id}/read`,{}).expect(204);assert.deepEqual((await prisma.notification.findUniqueOrThrow({where:{id:own.id}})).readAt,readAt);
  await prisma.roleAssignment.update({where:{userId_role:{userId:finance.id,role:'FINANCE'}},data:{revokedAt:new Date()}});assert.equal(orderNotificationsSchema.parse((await get(finance,'/order-notifications').expect(200)).body).items.length,0);await prisma.roleAssignment.update({where:{userId_role:{userId:finance.id,role:'FINANCE'}},data:{revokedAt:null}});
  for(const who of [marketing,finance,store,admin,qc])await post(who,`/orders/${order.id}/accept`,{idempotencyKey:key(),expectedVersion:0,reason:'DEMO/UNAPPROVED bypass'}).expect(403);
  const clarify={idempotencyKey:key(),expectedVersion:0,reason:'DEMO/UNAPPROVED clarification request'};order=orderDetailSchema.parse((await post(prod,`/orders/${order.id}/request-clarification`,clarify).expect(200)).body);assert.equal(order.status,'CLARIFICATION_REQUIRED');await post(prod,`/orders/${order.id}/request-clarification`,clarify).expect(200);
  await post(prod,`/orders/${order.id}/accept`,{idempotencyKey:key(),expectedVersion:1,reason:'DEMO/UNAPPROVED premature acceptance'}).expect(409);
  order=orderDetailSchema.parse((await post(marketing,`/orders/${order.id}/respond-clarification`,{idempotencyKey:key(),expectedVersion:1,reason:'DEMO/UNAPPROVED response without changing terms'}).expect(200)).body);assert.equal(order.status,'CONFIRMED');assert.equal(order.version,2);
  await post(prod,`/orders/${order.id}/accept`,{idempotencyKey:key(),expectedVersion:0,reason:'DEMO/UNAPPROVED stale decision'}).expect(409);
  const accept={idempotencyKey:key(),expectedVersion:2,reason:'DEMO/UNAPPROVED acceptance'};order=orderDetailSchema.parse((await post(prod,`/orders/${order.id}/accept`,accept).expect(200)).body);assert.equal(order.status,'ACCEPTED');assert.equal(order.version,3);assert.equal(order.timeline.length,4);await post(prod,`/orders/${order.id}/accept`,accept).expect(200);await post(prod,`/orders/${order.id}/accept`,{...accept,idempotencyKey:key(),expectedVersion:3}).expect(409);
  assert.ok(orderNotificationsSchema.parse((await get(marketing,'/order-notifications').expect(200)).body).items.some(n=>n.link==='/orders/'+order.id));
  const fresh=orderDetailSchema.parse((await post(marketing,'/orders',payload()).expect(201)).body);const results=await Promise.all([post(prod,`/orders/${fresh.id}/accept`,{idempotencyKey:key(),expectedVersion:0,reason:'DEMO/UNAPPROVED race accept'}),post(prod,`/orders/${fresh.id}/request-clarification`,{idempotencyKey:key(),expectedVersion:0,reason:'DEMO/UNAPPROVED race clarify'})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal((await prisma.orderTransition.count({where:{orderId:fresh.id}})),2);
  await assert.rejects(()=>prisma.salesOrder.update({where:{id:order.id},data:{requirements:'Tamper'}}));await assert.rejects(()=>prisma.orderItem.update({where:{id:order.items[0]!.id},data:{quantity:'99'}}));await assert.rejects(()=>prisma.contractReference.update({where:{id:contract.id},data:{approvalEvidence:'Tamper'}}));await assert.rejects(()=>prisma.orderTransition.deleteMany({where:{orderId:order.id}}));
  const filter=orderListSchema.parse((await get(prod,'/orders?status=ACCEPTED&customerId='+customer.id+'&productId='+products[0]!.id+'&q='+input.reference.toLowerCase()).expect(200)).body);assert.equal(filter.total,1);assert.equal(filter.items[0]!.id,order.id);await get(prod,'/orders?page=0').expect(400);await get(prod,'/orders?dueFrom=2030-01-02T00:00:00Z&dueTo=2030-01-01T00:00:00Z').expect(400);await get(prod,'/orders/inbox?status=ACCEPTED').expect(400);
  const inactive=await prisma.roleAssignment.findMany({where:{role:'STORE',revokedAt:null}});await prisma.roleAssignment.updateMany({where:{id:{in:inactive.map(r=>r.id)}},data:{revokedAt:new Date()}});
  const pendingInput=payload();const pending=orderDetailSchema.parse((await post(marketing,'/orders',pendingInput).expect(201)).body);let event=await prisma.outboxEvent.findUniqueOrThrow({where:{deduplicationKey:'orders:'+pendingInput.idempotencyKey}});assert.equal(event.status,'PENDING');assert.match(event.lastError??'',/STORE/);
  await prisma.roleAssignment.updateMany({where:{id:{in:inactive.map(r=>r.id)}},data:{revokedAt:null}});await prisma.outboxEvent.update({where:{id:event.id},data:{availableAt:new Date(0)}});
  await prisma.$executeRawUnsafe(`CREATE FUNCTION fail_order_notification() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."eventId"='${event.id}'::uuid THEN RAISE EXCEPTION 'DEMO/UNAPPROVED injected notification failure'; END IF; RETURN NEW; END $$`);
  await prisma.$executeRawUnsafe('CREATE TRIGGER fail_order_notification BEFORE INSERT ON "Notification" FOR EACH ROW EXECUTE FUNCTION fail_order_notification()');
  try{await app.get(OrderNotifications).retryOnce();event=await prisma.outboxEvent.findUniqueOrThrow({where:{id:event.id}});assert.equal(event.status,'FAILED');assert.ok(event.lastError);}finally{await prisma.$executeRawUnsafe('DROP TRIGGER fail_order_notification ON "Notification"');await prisma.$executeRawUnsafe('DROP FUNCTION fail_order_notification()');}
  await prisma.outboxEvent.update({where:{id:event.id},data:{availableAt:new Date(0)}});await app.get(OrderNotifications).retryOnce();event=await prisma.outboxEvent.findUniqueOrThrow({where:{id:event.id}});assert.equal(event.status,'DELIVERED');assert.equal(await prisma.notification.count({where:{eventId:event.id,recipientId:dual.id}}),1);assert.ok((await get(store,'/order-notifications').expect(200)).body.items.some((n:{link:string})=>n.link==='/orders/'+pending.id));
  await prisma.$executeRawUnsafe(`CREATE FUNCTION fail_order_notification_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'DEMO/UNAPPROVED injected atomic failure'; END $$`);await prisma.$executeRawUnsafe('CREATE TRIGGER fail_order_notification_insert BEFORE INSERT ON "Notification" FOR EACH ROW EXECUTE FUNCTION fail_order_notification_insert()');const failed=payload();
  try{await post(marketing,'/orders',failed).expect(500);assert.equal(await prisma.salesOrder.count({where:{reference:failed.reference}}),0);assert.equal(await prisma.outboxEvent.count({where:{deduplicationKey:'orders:'+failed.idempotencyKey}}),0);}finally{await prisma.$executeRawUnsafe('DROP TRIGGER fail_order_notification_insert ON "Notification"');await prisma.$executeRawUnsafe('DROP FUNCTION fail_order_notification_insert()');}
  await post(marketing,'/orders',failed).expect(201);
  const direct=orderDetailSchema.parse((await post(marketing,'/orders',payload()).expect(201)).body);await assert.rejects(()=>prisma.salesOrder.update({where:{id:direct.id},data:{status:'ACCEPTED',version:1}}));assert.equal((await prisma.salesOrder.findUniqueOrThrow({where:{id:direct.id}})).status,'CONFIRMED');
  assert.equal(JSON.stringify(order).includes('passwordHash'),false);assert.equal(JSON.stringify(order).includes('unitPrice'),false);assert.equal(await prisma.productionBatch.count({where:{orderItem:{orderId:order.id}}}),0);
 }finally{await app.close();}
}
