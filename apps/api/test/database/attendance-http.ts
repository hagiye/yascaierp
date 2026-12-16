import { demoTenantOwnership } from './tenant-fixture.js';
import 'reflect-metadata';
import { randomBytes,randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { AuthModule } from '../../src/auth/auth.module.js';
import { tokenHash } from '../../src/auth/password.js';
import { validateEnvironment } from '../../src/config.js';
import { AttendanceModule } from '../../src/attendance/attendance.controller.js';

export async function verifyAttendanceHttp(databaseUrl:string,prisma:PrismaClient){
 const origin='http://127.0.0.1:5173';class TestModule{}
 Module({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true,validate:env=>validateEnvironment({...env,NODE_ENV:'test',DATABASE_URL:databaseUrl,WEB_ORIGIN:origin})}),AuthModule,AttendanceModule]})(TestModule);
 const app=await NestFactory.create(TestModule,{logger:false});app.setGlobalPrefix('api');await app.init();
 try{
  const actor=async(role:'HR'|'SUPERVISOR'|'EMPLOYEE'|'PAYROLL_REVIEWER'|'PRODUCTION')=>{const user=await prisma.user.create({data:{email:randomUUID()+'@attendance-demo.invalid',displayName:'DEMO/UNAPPROVED attendance '+role,active:true,developmentOnly:true,companyMemberships:{create:demoTenantOwnership}}});await prisma.roleAssignment.create({data:{userId:user.id,role,grantedById:user.id}});const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await prisma.authSession.create({data:{userId:user.id,tokenHash:tokenHash(token),csrfToken:csrf,expiresAt:new Date(Date.now()+3600000)}});return {id:user.id,cookie:'yascai_session='+token,csrf};};
  const hr=await actor('HR'),employee=await actor('EMPLOYEE'),payroll=await actor('PAYROLL_REVIEWER'),production=await actor('PRODUCTION');
  const http=()=>request(app.getHttpServer());
  const get=(a:typeof hr,path:string)=>http().get('/api'+path).set('Cookie',a.cookie);
  const post=(a:typeof hr,path:string,body:object)=>http().post('/api'+path).set('Cookie',a.cookie).set('Origin',origin).set('X-CSRF-Token',a.csrf).send(body);
  await http().get('/api/attendance/employees').expect(401);
  await get(employee,'/attendance/employees').expect(403);
  const created=await post(hr,'/attendance/employees',{employeeCode:'DEMO-ATT-'+randomUUID().slice(0,8),displayName:'DEMO/UNAPPROVED employee',department:'PRODUCTION',timezone:'Africa/Nairobi',userId:employee.id,active:true}).expect(201);
  const employeeRecord=created.body as {id:string};
  await post(hr,'/attendance/shifts',{name:'DEMO Shift '+randomUUID().slice(0,8),timezone:'Africa/Nairobi',startTime:'06:00',endTime:'14:00',lateGraceMinutes:10,active:true}).expect(201);
  const record=await prisma.attendanceRecord.create({data:{employeeId:employeeRecord.id,date:'2026-11-30',checkInAt:new Date('2026-11-30T06:20:00Z'),checkOutAt:new Date('2026-11-30T14:05:00Z'),status:'LATE',missingPunch:false,latenessMinutes:10,source:'DEMO',sourceReference:randomUUID()}});
  await post(employee,'/attendance/corrections',{recordId:record.id,checkInAt:'2026-11-30T06:00:00Z',checkOutAt:'2026-11-30T14:05:00Z',reason:'DEMO/UNAPPROVED shift correction'}).expect(201);
  await post(production,'/attendance/corrections',{recordId:record.id,checkInAt:'2026-11-30T06:00:00Z',checkOutAt:'2026-11-30T14:05:00Z',reason:'DEMO/UNAPPROVED unauthorized correction'}).expect(403);
  await get(payroll,'/attendance/monthly?month=2026-11').expect(200);
 }finally{await app.close();}
}
