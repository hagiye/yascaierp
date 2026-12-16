import { demoTenantOwnership } from './tenant-fixture.js';
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { notificationCenterSchema,type Role } from '@yascai/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { AuthModule } from '../../src/auth/auth.module.js';
import { tokenHash } from '../../src/auth/password.js';
import { validateEnvironment } from '../../src/config.js';
import { OrdersModule } from '../../src/orders/orders.module.js';
import { OrderNotifications } from '../../src/orders/notifications.js';
export async function verifyNotificationsHttp(databaseUrl:string,prisma:PrismaClient){
 const origin='http://127.0.0.1:5173';class TestModule{}
 Module({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true,validate:env=>validateEnvironment({...env,NODE_ENV:'test',DATABASE_URL:databaseUrl,WEB_ORIGIN:origin})}),AuthModule,OrdersModule]})(TestModule);
 const app=await NestFactory.create(TestModule,{logger:false});app.setGlobalPrefix('api');await app.init();
 try{
  async function actor(roles:Role[]){const u=await prisma.user.create({data:{email:randomUUID()+'@notifications-demo.invalid',displayName:'DEMO/UNAPPROVED notification test',active:true,developmentOnly:true,companyMemberships:{create:demoTenantOwnership}}});for(const role of roles)await prisma.roleAssignment.create({data:{userId:u.id,role,grantedById:u.id}});const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await prisma.authSession.create({data:{userId:u.id,tokenHash:tokenHash(token),csrfToken:csrf,expiresAt:new Date(Date.now()+3600000)}});return {id:u.id,cookie:'yascai_session='+token,csrf};}
  const qa=await actor(['QA_MANAGER']),other=await actor(['QC_TECHNICIAN']),prod=await actor(['PRODUCTION']),gm=await actor(['GENERAL_MANAGER']);
  const service=app.get(OrderNotifications),http=()=>request(app.getHttpServer());
  const get=(u:typeof qa,path='/notifications')=>http().get('/api'+path).set('Cookie',u.cookie);
  const post=(u:typeof qa,path:string,body:object={})=>http().post('/api'+path).set('Cookie',u.cookie).set('Origin',origin).set('X-CSRF-Token',u.csrf).send(body);
  const id=randomUUID(),key=randomUUID();
  await prisma.$transaction(tx=>service.alert(tx,'QC_FAILED',id,'ProductionBatch','/manufacturing/batches/'+id,'DEMO/UNAPPROVED unique notification evidence',key));
  let data=notificationCenterSchema.parse((await get(qa,'/notifications?priority=CRITICAL&department=QC&search=unique%20notification').expect(200)).body);
  assert.equal(data.items.length,1);let notice=data.items[0]!;assert.equal(notice.eventType,'QC_FAILED');assert.ok(notice.acknowledgementDueAt);
  await http().get('/api/notifications').expect(401);await get(qa,'/notifications?recipientId='+other.id).expect(400);await get(qa,'/notifications?page=0').expect(400);
  await post(other,'/notifications/'+notice.id+'/acknowledge').expect(404);
  await http().post('/api/notifications/'+notice.id+'/acknowledge').set('Cookie',qa.cookie).set('Origin',origin).send({}).expect(403);
  await Promise.all([post(qa,'/notifications/'+notice.id+'/acknowledge').expect(204),post(qa,'/notifications/'+notice.id+'/acknowledge').expect(204)]);
  const acknowledged=await prisma.notification.findUniqueOrThrow({where:{id:notice.id}});assert.ok(acknowledged.readAt);assert.ok(acknowledged.acknowledgedAt);assert.equal(await prisma.notificationActivity.count({where:{notificationId:notice.id,action:'ACKNOWLEDGED'}}),1);
  await assert.rejects(()=>prisma.notificationActivity.deleteMany({where:{notificationId:notice.id}}));
  await post(prod,'/notifications/preferences',{mutedDepartments:['QC']}).expect(201);
  await prisma.$transaction(tx=>service.alert(tx,'QC_PASSED',id,'ProductionBatch','/manufacturing/batches/'+id,'DEMO/UNAPPROVED normal preference',randomUUID()));
  assert.equal(await prisma.notification.count({where:{recipientId:prod.id,event:{eventType:'QC_PASSED',entityId:id}}}),0);
  await prisma.$transaction(tx=>service.alert(tx,'QC_FAILED',id,'ProductionBatch','/manufacturing/batches/'+id,'DEMO/UNAPPROVED critical preference',randomUUID()));
  assert.ok(await prisma.notification.count({where:{recipientId:prod.id,event:{eventType:'QC_FAILED',entityId:id}}}));
  await prisma.roleAssignment.update({where:{userId_role:{userId:qa.id,role:'QA_MANAGER'}},data:{revokedAt:new Date()}});
  assert.equal(notificationCenterSchema.parse((await get(qa).expect(200)).body).total,0);await post(qa,'/notifications/'+notice.id+'/read').expect(404);
  await prisma.roleAssignment.update({where:{userId_role:{userId:qa.id,role:'QA_MANAGER'}},data:{revokedAt:null}});
  const second=(await prisma.notification.findFirstOrThrow({where:{recipientId:qa.id,acknowledgedAt:null,event:{entityId:id,eventType:'QC_FAILED'}}}));
  await prisma.notification.update({where:{id:second.id},data:{acknowledgementDueAt:new Date(0)}});
  await Promise.all([service.escalateOnce(),service.escalateOnce()]);
  assert.equal(await prisma.outboxEvent.count({where:{deduplicationKey:'notification-escalation:'+second.id}}),1);
  assert.equal(await prisma.notificationActivity.count({where:{notificationId:second.id,action:'ESCALATED'}}),1);
  const escalation=await prisma.outboxEvent.findUniqueOrThrow({where:{deduplicationKey:'notification-escalation:'+second.id}});
  assert.equal(await prisma.notification.count({where:{eventId:escalation.id,recipientId:gm.id}}),1);
  // Reading is not acknowledgement, and acknowledgement never clears the business QC gate.
  data=notificationCenterSchema.parse((await get(qa,'/notifications?status=ESCALATED').expect(200)).body);notice=data.items.find(n=>n.id===second.id)!;assert.ok(notice.escalatedAt);assert.equal(notice.acknowledgedAt,null);
  const count=await prisma.outboxEvent.count({where:{entityId:id}});await prisma.$transaction(tx=>service.alert(tx,'QC_FAILED',id,'ProductionBatch','/manufacturing/batches/'+id,'DEMO/UNAPPROVED unique notification evidence',key));assert.equal(await prisma.outboxEvent.count({where:{entityId:id}}),count);
 }finally{await app.close();}
}
