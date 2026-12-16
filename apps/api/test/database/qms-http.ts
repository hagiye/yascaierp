import { demoTenantOwnership } from './tenant-fixture.js';
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import type { Role } from '@yascai/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { AuthModule } from '../../src/auth/auth.module.js';
import { tokenHash } from '../../src/auth/password.js';
import { validateEnvironment } from '../../src/config.js';
import { QmsModule } from '../../src/qms/qms.module.js';
export async function verifyQmsHttp(databaseUrl:string,prisma:PrismaClient){
 const origin='http://127.0.0.1:5173';class TestModule{}
 Module({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true,validate:env=>validateEnvironment({...env,NODE_ENV:'test',DATABASE_URL:databaseUrl,WEB_ORIGIN:origin})}),AuthModule,QmsModule]})(TestModule);
 const app=await NestFactory.create(TestModule,{logger:false});app.setGlobalPrefix('api');await app.init();
 try{
  const actor=async(role:Role)=>{const u=await prisma.user.create({data:{email:randomUUID()+'@qms-demo.invalid',displayName:'DEMO/UNAPPROVED QMS',active:true,developmentOnly:true,companyMemberships:{create:demoTenantOwnership}}});await prisma.roleAssignment.create({data:{userId:u.id,role,grantedById:u.id}});const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await prisma.authSession.create({data:{userId:u.id,tokenHash:tokenHash(token),csrfToken:csrf,expiresAt:new Date(Date.now()+3600000)}});return {id:u.id,cookie:'yascai_session='+token,csrf};};
  const qa=await actor('QA_MANAGER'),production=await actor('PRODUCTION'),qc=await actor('QC_TECHNICIAN'),admin=await actor('ADMIN');
  const http=()=>request(app.getHttpServer());
  const post=(command:object,who=qa,key=randomUUID())=>http().post('/api/quality-management/commands').set('Cookie',who.cookie).set('Origin',origin).set('X-CSRF-Token',who.csrf).send({key,command});
  const reason='DEMO/UNAPPROVED quality integration fixture';
  await http().get('/api/quality-management').expect(401);
  await post({action:'sop',code:'DEMO-ADMIN',title:'DEMO',content:reason,demoOnly:true,reason},admin).expect(403);
  const sop={action:'sop',code:'DEMO-'+randomUUID(),title:'DEMO SOP',content:reason,demoOnly:false,reason};
  const key=randomUUID(),created=await post(sop,production,key).expect(201);
  assert.equal((await post(sop,production,key).expect(201)).body.id,created.body.id);
  await post({...sop,title:'CHANGED'},production,key).expect(409);
  await post({action:'review',documentId:created.body.id,decision:'QA_APPROVE',reason},production).expect(403);
  await post({action:'review',documentId:created.body.id,decision:'PRODUCTION_APPROVE',reason},production).expect(201);
  await post({action:'review',documentId:created.body.id,decision:'QA_APPROVE',reason}).expect(201);
  await assert.rejects(()=>prisma.qualityDocument.update({where:{id:created.body.id},data:{body:{content:'altered'}}}));
  await assert.rejects(()=>prisma.qualityDocument.delete({where:{id:created.body.id}}));
  await post({action:'review',documentId:created.body.id,decision:'WITHDRAW',reason}).expect(201);
  await post({action:'review',documentId:created.body.id,decision:'QA_APPROVE',reason}).expect(409);
  const calibration=await post({action:'calibration',instrumentReference:'DEMO-'+randomUUID(),certificateReference:'DEMO CERT',validFrom:'2026-01-01',validUntil:'2099-01-01',outcome:'PASS',evidence:reason,reason},qc).expect(201);
  await post({action:'review',documentId:calibration.body.id,decision:'QA_APPROVE',reason}).expect(201);
  const customer=await prisma.customer.create({data:{code:'DEMO-'+randomUUID(),name:reason}});
  const complaint=await prisma.customerComplaint.create({data:{reference:'CMP-'+randomUUID(),idempotencyKey:randomUUID(),customerId:customer.id,ownerId:qa.id,quantity:'1',allegedIssue:reason,severity:'MEDIUM',reportedAt:new Date(),promisedResponseAt:new Date(Date.now()+86400000),status:'ASSIGNED_QA_AND_PRODUCTION'}});
  await prisma.complaintInvestigation.createMany({data:[{complaintId:complaint.id,department:'QA',ownerId:qa.id,dueAt:new Date('2099-01-01')},{complaintId:complaint.id,department:'PRODUCTION',ownerId:production.id,dueAt:new Date('2099-01-01')}]});
  const plan={action:'capa-plan',complaintId:complaint.id,ownerId:production.id,dueAt:'2099-01-01T00:00:00Z',rootCause:reason,correctiveAction:reason,preventiveAction:reason,reason};
  await post(plan).expect(409);
  for(const [department,who] of [['QA',qa],['PRODUCTION',production]] as const)await post({action:'investigate',complaintId:complaint.id,department,findings:reason,rootCause:reason,evidence:reason,reason},who).expect(201);
  const investigation=await prisma.complaintInvestigation.findUniqueOrThrow({where:{complaintId_department:{complaintId:complaint.id,department:'QA'}}});
  await assert.rejects(()=>prisma.complaintInvestigation.update({where:{id:investigation.id},data:{findings:'changed'}}));
  const capa=await post(plan).expect(201);
  await post({action:'capa-verify',capaId:capa.body.id,effective:true,evidence:reason,reason}).expect(409);
  await post({action:'capa-implement',capaId:capa.body.id,evidence:reason,reason},production).expect(201);
  await post({action:'capa-verify',capaId:capa.body.id,effective:true,evidence:reason,reason}).expect(201);
  await post({action:'complaint-close',complaintId:complaint.id,customerResponse:reason,reason}).expect(409);
  await post({action:'complaint-disposition',complaintId:complaint.id,disposition:'NO_DEFECT',reason}).expect(201);
  await post({action:'complaint-close',complaintId:complaint.id,customerResponse:reason,reason}).expect(201);
  assert.equal((await prisma.customerComplaint.findUniqueOrThrow({where:{id:complaint.id}})).status,'CLOSED');
  assert.ok(await prisma.auditEntry.count({where:{entityType:'QualityManagement'}}));
 }finally{await app.close();}
}
