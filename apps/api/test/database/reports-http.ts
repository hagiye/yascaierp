import { demoTenantOwnership } from './tenant-fixture.js';
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { AuthModule } from '../../src/auth/auth.module.js';
import { tokenHash } from '../../src/auth/password.js';
import { validateEnvironment } from '../../src/config.js';
import { ReportsModule } from '../../src/reports/reports.module.js';
import { OrdersModule } from '../../src/orders/orders.module.js';

export async function verifyReportsHttp(databaseUrl:string,prisma:PrismaClient){
 const origin='http://127.0.0.1:5173';class TestModule{}
 Module({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true,validate:env=>validateEnvironment({...env,NODE_ENV:'test',DATABASE_URL:databaseUrl,WEB_ORIGIN:origin})}),AuthModule,OrdersModule,ReportsModule]})(TestModule);
 const app=await NestFactory.create(TestModule,{logger:false});app.setGlobalPrefix('api');await app.init();
 try{
  const actor=async(role:'MARKETING'|'FINANCE'|'QC_TECHNICIAN'|'ADMIN')=>{const user=await prisma.user.create({data:{email:randomUUID()+'@reports-demo.invalid',displayName:'DEMO/UNAPPROVED report '+role,active:true,developmentOnly:true,companyMemberships:{create:demoTenantOwnership}}});await prisma.roleAssignment.create({data:{userId:user.id,role,grantedById:user.id}});const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await prisma.authSession.create({data:{userId:user.id,tokenHash:tokenHash(token),csrfToken:csrf,expiresAt:new Date(Date.now()+3600000)}});return {id:user.id,cookie:'yascai_session='+token,csrf};};
  const marketing=await actor('MARKETING'),finance=await actor('FINANCE'),qc=await actor('QC_TECHNICIAN');
  const http=()=>request(app.getHttpServer()),get=(a:typeof marketing,path:string)=>http().get('/api'+path).set('Cookie',a.cookie),post=(a:typeof marketing,path:string,body:object)=>http().post('/api'+path).set('Cookie',a.cookie).set('Origin',origin).set('X-CSRF-Token',a.csrf).send(body);
  await http().get('/api/reports/catalog').expect(401);
  await get(qc,'/reports/catalog').expect(200);
  await get(qc,'/reports/preview?kind=FINANCE_BUDGET&from=2026-11-01&to=2026-11-30&timezone=Africa/Nairobi&groupBy=MONTH').expect(403);
  const preview=(await get(marketing,'/reports/preview?kind=ORDERS&from=2026-11-01&to=2026-11-30&timezone=Africa/Nairobi&groupBy=MONTH&search=DEMO').expect(200)).body;
  assert.equal(preview.title,'Customer orders and fulfillment');
  await get(marketing,'/reports/preview?kind=ORDERS&from=2026-12-01&to=2026-11-01&timezone=Africa/Nairobi&groupBy=MONTH').expect(400);
  await post(marketing,'/reports/run',{idempotencyKey:randomUUID(),query:{kind:'ORDERS',from:'2026-11-01',to:'2026-11-30',timezone:'Africa/Nairobi',groupBy:'MONTH',search:'DEMO'}}).expect(201);
  await post(marketing,'/reports/schedules',{idempotencyKey:randomUUID(),expectedVersion:0,name:'DEMO/UNAPPROVED report',query:{kind:'ORDERS',from:'2026-11-01',to:'2026-11-30',timezone:'Africa/Nairobi',groupBy:'MONTH',search:''},recipientIds:[marketing.id,finance.id],enabled:true,frequency:'WEEKLY',time:'09:00',timezone:'Africa/Nairobi',weekday:1,dayOfMonth:1,window:'PREVIOUS_PERIOD'}).expect(201);
 }finally{await app.close();}
}
