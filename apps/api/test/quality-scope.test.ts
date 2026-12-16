import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Module } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import request from 'supertest';
import { permissionsForRoles, type Role, type SessionUser, type TenantScope } from '@yascai/shared';
import { AccessGuard } from '../src/auth/access.guard.js';
import type { AuthService } from '../src/auth/auth.service.js';
import type { AuthContext } from '../src/auth/http.js';
import { activeTenantScope, tenantRecordScope } from '../src/auth/tenant.js';
import type { DatabaseService } from '../src/database.service.js';
import { ManufacturingService } from '../src/manufacturing/manufacturing.service.js';
import type { OrderNotifications } from '../src/orders/notifications.js';
import type { OrderTx } from '../src/orders/transaction.js';
import { QualityController } from '../src/quality/quality.module.js';
import { QualityService } from '../src/quality/quality.service.js';
import { ReleaseController } from '../src/release/release.module.js';
import { ReleaseService } from '../src/release/release.service.js';

const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const scope:TenantScope={companyId:id(1),companyCode:'DEMO',companyName:'DEMO/UNAPPROVED',branchId:id(2),branchCode:'DEMO',branchName:'DEMO/UNAPPROVED',departmentId:id(3),departmentCode:'ERP',departmentName:'DEMO/UNAPPROVED'};
const reason='DEMO/UNAPPROVED quality scope regression';
const batchId=id(10),stageId=id(11),ncId=id(12);
const actor=(role:Role):SessionUser=>({id:id(20),email:'demo@example.invalid',displayName:reason,developmentOnly:true,roles:[role],permissions:permissionsForRoles([role])});
const action={idempotencyKey:id(30),reason};
const inspection={...action,sampleIdentity:reason,instrumentReference:reason,observedAt:'2026-01-01T00:00:00.000Z',results:[{checkId:id(13),methodReference:reason,numericValue:'1',qualitativeValue:null,evidence:reason,attachments:[]}]};
const completion={...action,quantity:'1',completedAt:'2026-01-01T00:00:00.000Z',operator:reason,measurements:[],deviations:''};
const production={...action,quantity:'1',completedAt:completion.completedAt,deviations:'',packagingConfirmed:true,identityConfirmed:true,packagingReference:reason,productLotReference:'DEMO-LOT'};

function fixture() {
 const reads:Record<string,unknown>[]=[];
 let relatedReads=0;
 const tx={
  $queryRaw:async()=>[],
  outboxEvent:{findUnique:async()=>null},
  productionBatch:{findFirst:async({where}:{where:Record<string,unknown>})=>{reads.push(where);return null;},findMany:async({where}:{where:Record<string,unknown>})=>{reads.push(where);return [];}},
  batchStage:{findMany:async({where}:{where:Record<string,unknown>})=>{reads.push(where);return [];},findFirst:async()=>{relatedReads++;throw new Error('Foreign evidence must not be read');}},
 };
 const db={client:{...tx,$transaction:async(run:(value:typeof tx)=>unknown)=>run(tx)}} as unknown as DatabaseService;
 const events={} as OrderNotifications;
 const manufacturing=new ManufacturingService(db,events);
 const quality=new QualityService(db,manufacturing);
 const release=new ReleaseService(db,manufacturing,quality,events);
 return {quality,release,reads,relatedReads:()=>relatedReads};
}

test('quality scopes reject absent company, branch or department without an unscoped fallback',()=>{
 for(const value of [null,undefined,{...scope,companyId:''},{...scope,branchId:null},{...scope,departmentId:null}]) {
  assert.throws(()=>tenantRecordScope(value),/company, branch and department/);
  assert.throws(()=>activeTenantScope({auth:{activeScope:value}} as never),/company, branch and department/);
 }
 assert.deepEqual(tenantRecordScope(scope),{companyId:scope.companyId,branchId:scope.branchId,departmentId:scope.departmentId});
});

test('stage QC, QA release and final QC queues filter by the active record ownership',async()=>{
 const f=fixture();
 assert.deepEqual(await f.quality.list(scope),[]);
 assert.deepEqual(await f.release.list(scope),[]);
 assert.deepEqual(await f.release.finalQueue(scope),[]);
 const ownership=tenantRecordScope(scope);
 assert.deepEqual(f.reads[0],{batch:{...ownership,initializedAt:{not:null}},status:{not:'WAITING'}});
 assert.deepEqual(f.reads[1],{...ownership,initializedAt:{not:null}});
 assert.deepEqual(f.reads[2],{...ownership,initializedAt:{not:null},finalProductionRecords:{some:{}}});
});

test('direct quality reads reject incomplete scopes before reaching persistence',async()=>{
 const f=fixture(),incomplete={...scope,branchId:null};
 for(const run of [
  ()=>f.quality.list(incomplete),()=>f.quality.detail(batchId,stageId,incomplete),
  ()=>f.release.list(incomplete),()=>f.release.finalQueue(incomplete),
  ()=>f.release.inspection(batchId,incomplete),()=>f.release.detail(batchId,incomplete),
 ])await assert.rejects(run,{status:403});
 assert.equal(f.reads.length,0);
});

test('foreign batch details are rejected before reading QC evidence or release dossiers',async()=>{
 for(const changed of [{companyId:id(101)},{branchId:id(102)},{departmentId:id(103)}]) {
  const f=fixture(),foreign={...scope,...changed};
  await assert.rejects(()=>f.quality.detail(batchId,stageId,foreign),{status:404});
  await assert.rejects(()=>f.release.inspection(batchId,foreign),{status:404});
  await assert.rejects(()=>f.release.detail(batchId,foreign),{status:404});
  assert.equal(f.relatedReads(),0);
  for(const where of f.reads)assert.deepEqual(where,{id:batchId,...tenantRecordScope(foreign)});
 }
});

test('all nine QC and QA commands use the scoped batch lock before any controlled action',async()=>{
 const f=fixture(),qc=actor('QC_TECHNICIAN'),qa=actor('QA_MANAGER'),prod=actor('PRODUCTION');
 const commands=[
  ()=>f.quality.record(batchId,stageId,inspection,qc,scope),
  ()=>f.quality.review(batchId,stageId,action,qc,scope),
  ()=>f.quality.disposition(batchId,stageId,ncId,{...action,decision:'HOLD'},qa,scope),
  ()=>f.quality.submitRework(batchId,stageId,completion,prod,scope),
  ()=>f.release.production(batchId,production,prod,scope),
  ()=>f.release.measurements(batchId,inspection,qc,scope),
  ()=>f.release.review(batchId,action,qc,scope),
  ()=>f.release.disposition(batchId,ncId,{...action,decision:'HOLD'},qa,scope),
  ()=>f.release.decision(batchId,{...action,decision:'APPROVE',expiresOn:'2030-01-01'},qa,scope),
 ];
 for(const run of commands)await assert.rejects(run,{status:404});
 assert.equal(f.reads.length,9);
 for(const where of f.reads)assert.deepEqual(where,{id:batchId,...tenantRecordScope(scope)});
 assert.equal(f.relatedReads(),0);
});

test('adding tenant scope preserves independent QC and QA authority',async()=>{
 const f=fixture();
 for(const role of ['ADMIN','PRODUCTION'] as Role[]) {
  await assert.rejects(()=>f.quality.review(batchId,stageId,action,actor(role),scope),{status:403});
  await assert.rejects(()=>f.release.review(batchId,action,actor(role),scope),{status:403});
  await assert.rejects(()=>f.release.decision(batchId,{...action,decision:'APPROVE'},actor(role),scope),{status:403});
 }
 assert.equal(f.reads.length,0);
});

test('same-scope stage review still blocks pending, missing and unapproved mandatory QC',async()=>{
 const approved={scope:'STAGE',status:'APPROVED',demoOnly:false,approvedAt:new Date(),qaApprovedById:id(21),productionApprovedById:id(22),version:1,qCCheckDefinition_specification:[{id:id(13),mandatory:true}]};
 for(const scenario of ['pending','missing-result','unapproved','missing-definition']) {
  const spec=scenario==='missing-definition'?null:{...approved,demoOnly:scenario==='unapproved'};
  const check={id:id(14),sourceCheckId:id(13),specificationVersion:1,mandatory:true};
  const tx={
   $queryRaw:async()=>[],outboxEvent:{findUnique:async()=>null},
   productionBatch:{findFirst:async()=>({materialAllocation:{}}),findUnique:async()=>({initializedAt:new Date(),status:'IN_PROGRESS'}),count:async()=>0},
   stageExecution:{count:async()=>0},auditEntry:{count:async()=>0},
   batchStage:{findFirst:async()=>({status:'AWAITING_QC',sourceStage:{qcSpecification:spec},frozenQCCheck_stage:[check]})},
   qCAttempt:{findFirst:async()=>scenario==='pending'?null:{qCReview_attempt:[],qCResult_attempt:[]}},
  };
  const db={client:{$transaction:async(run:(value:typeof tx)=>unknown)=>run(tx)}} as unknown as DatabaseService;
  const service=new QualityService(db,new ManufacturingService(db,{} as OrderNotifications));
  await assert.rejects(()=>service.review(batchId,stageId,action,actor('QC_TECHNICIAN'),scope),{status:409});
 }
});

test('idempotent QC retries cannot replay across company, branch or department scopes',async()=>{
 const f=fixture();
 let recordedHash='';
 const manufacturing={lock:async()=>{throw new Error('Replay must not execute the action');}} as unknown as ManufacturingService;
 const db={client:{$transaction:async(run:(tx:OrderTx)=>unknown)=>run({
  $queryRaw:async()=>[],outboxEvent:{findUnique:async()=>({entityId:batchId,payload:{requestHash:recordedHash}})},
 } as unknown as OrderTx)}} as unknown as DatabaseService;
 const {createHash}=await import('node:crypto');
 recordedHash=createHash('sha256').update(JSON.stringify({actorId:actor('QC_TECHNICIAN').id,operation:'QC_REVIEWED',input:{batchId,stageId,...action,tenant:tenantRecordScope(scope)}})).digest('hex');
 const service=new QualityService(db,manufacturing);
 service.detail=f.quality.detail.bind(f.quality);
 await assert.rejects(()=>service.review(batchId,stageId,action,actor('QC_TECHNICIAN'),scope),{status:404});
 for(const changed of [{companyId:id(101)},{branchId:id(102)},{departmentId:id(103)}]) {
  await assert.rejects(()=>service.review(batchId,stageId,action,actor('QC_TECHNICIAN'),{...scope,...changed}),/different content/);
 }
});

test('HTTP QC and QA routes forward authenticated scope and reject missing scope and forbidden roles',async()=>{
 let activeScope:TenantScope|null=scope;
 let currentActor=actor('QA_MANAGER');
 let calls=0;
 const service=Object.fromEntries(['list','detail','record','review','disposition','submitRework','finalQueue','inspection','production','measurements','decision'].map(name=>[name,async(...args:unknown[])=>{
  assert.deepEqual(args.at(-1),scope);calls++;return {ok:true};
 }]));
 class TestModule {}
 Module({controllers:[QualityController,ReleaseController],providers:[{provide:QualityService,useValue:service},{provide:ReleaseService,useValue:service}]})(TestModule);
 const app=await NestFactory.create(TestModule,{logger:false});
 const auth={authenticate:async()=>({user:currentActor,activeScope} as AuthContext),assertCsrf:()=>{}} as unknown as AuthService;
 app.setGlobalPrefix('api');app.useGlobalGuards(new AccessGuard(new Reflector(),auth));await app.init();
 const stage=`/api/quality/batches/${batchId}/stages/${stageId}`,final=`/api/qa/batches/${batchId}`;
 const routes:[Role,string,object|null][]=[
  ['QC_TECHNICIAN','/api/quality/stages',null],['QC_TECHNICIAN',stage,null],
  ['QC_TECHNICIAN',stage+'/measurements',inspection],['QC_TECHNICIAN',stage+'/review',action],
  ['QA_MANAGER',stage+`/nonconformities/${ncId}/disposition`,{...action,decision:'HOLD'}],['PRODUCTION',stage+'/submit-rework',completion],
  ['QA_MANAGER','/api/qa/batches',null],['QC_TECHNICIAN','/api/qa/final-inspections',null],
  ['QA_MANAGER',final,null],['QC_TECHNICIAN',final+'/final',null],['PRODUCTION',final+'/production-record',production],
  ['QC_TECHNICIAN',final+'/final/measurements',inspection],['QC_TECHNICIAN',final+'/final/review',action],
  ['QA_MANAGER',final+`/final/nonconformities/${ncId}/disposition`,{...action,decision:'HOLD'}],['QA_MANAGER',final+'/decision',{...action,decision:'APPROVE'}],
 ];
 const send=(path:string,body:object|null)=>body?request(app.getHttpServer()).post(path).send(body):request(app.getHttpServer()).get(path);
 try {
  for(const [role,path,body] of routes) {
   currentActor=actor(role);activeScope=scope;
   const response=await send(path,body);assert.ok([200,201].includes(response.status),`${path}: ${response.status}`);
   const before=calls;activeScope=null;await send(path,body).expect(403);assert.equal(calls,before);
  }
  assert.equal(calls,routes.length);activeScope=scope;currentActor=actor('PRODUCTION');
  await send(stage+'/review',action).expect(403);await send(final+'/decision',{...action,decision:'APPROVE'}).expect(403);
  currentActor=actor('ADMIN');await send(final+'/decision',{...action,decision:'APPROVE'}).expect(403);
  assert.equal(calls,routes.length);
 } finally {await app.close();}
});
