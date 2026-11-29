import assert from 'node:assert/strict';
import { batchViewSchema,qualityViewSchema,permissionsForRoles } from '@yascai/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { QualityModule } from '../../src/quality/quality.module.js';
import { manufacturingFixture } from './manufacturing-http.js';
import { DatabaseService } from '../../src/database.service.js';
import { orderRequest } from '../../src/orders/transaction.js';
export async function verifyQualityHttp(databaseUrl:string,p:PrismaClient){
 const f=await manufacturingFixture(databaseUrl,p,[QualityModule]);const {app,prod,qc,qa,admin,store,post,get,http,action,complete,batchId,path,reason}=f;
 try{
  // A duplicate must wait for a legitimate multi-query action and replay it once.
  const client=app.get(DatabaseService).client;const lockInput=action();const lockActor={id:prod.id,email:'demo@example.invalid',displayName:reason,developmentOnly:true,roles:['PRODUCTION'] as const,permissions:permissionsForRoles(['PRODUCTION'])};
  let entered!:()=>void;const enteredLock=new Promise<void>(resolve=>{entered=resolve;});let runs=0;
  const run=()=>orderRequest(client,lockInput.idempotencyKey,{...lockActor,roles:[...lockActor.roles]},'DEMO_LOCK_WAIT',lockInput,async(tx,hash)=>{runs++;entered();for(let i=0;i<3;i++)await tx.$queryRaw`SELECT pg_sleep(1)::text`;await tx.outboxEvent.create({data:{eventType:'DEMO/UNAPPROVED_LOCK_WAIT',entityType:'ProductionBatch',entityId:batchId,actorId:prod.id,deduplicationKey:'orders:'+lockInput.idempotencyKey,payload:{requestHash:hash}}});return batchId;});
  const firstLock=run();await enteredLock;const lockResults=await Promise.all([firstLock,run()]);assert.deepEqual(lockResults,[batchId,batchId]);assert.equal(runs,1);
  await f.issue();const batch=batchViewSchema.parse((await post(prod,path+'/initialize',action()).expect(200)).body);const first=batch.stages[0]!,second=batch.stages[1]!;const stagePath=path+'/stages/'+first.id;const qpath=`/quality/batches/${batchId}/stages/${first.id}`;
  await http().get('/api/quality/stages').expect(401);await get(store,'/quality/stages').expect(403);
  await post(prod,stagePath+'/start',action()).expect(200);await post(prod,stagePath+'/submit',complete()).expect(200);
  const view=()=>get(qc,qpath).expect(200);let inspection=qualityViewSchema.parse((await view()).body);
  const measured=(value:string)=>({...action(),sampleIdentity:reason,instrumentReference:reason,observedAt:new Date().toISOString(),results:inspection.checks.map(c=>({checkId:c.id,methodReference:c.methodReference,numericValue:c.kind==='QUANTITATIVE'?value:null,qualitativeValue:c.kind==='QUALITATIVE'?c.expectedValue:null,evidence:reason,attachments:['https://example.invalid/demo-evidence']}))});
  const next=()=>post(prod,path+'/stages/'+second.id+'/start',action()).expect(409);
  await next();await post(qc,qpath+'/review',action()).expect(409);for(const who of [prod,admin,qa,store])await post(who,qpath+'/measurements',measured('1.5')).expect(403);
  const dual=await f.actor(['PRODUCTION','QC_TECHNICIAN']);await post(dual,qpath+'/measurements',measured('1.5')).expect(403);
  await post(qc,qpath+'/measurements',{...measured('1.5'),outcome:'PASS'}).expect(400);await post(qc,qpath+'/measurements',{...measured('1.5'),results:[]}).expect(400);await post(qc,qpath+'/measurements',{...measured('1.5'),results:[{...measured('1.5').results[0]!,methodReference:'wrong method'}]}).expect(400);
  // Simulate a missing frozen checklist in this disposable database only.
  const frozen=await p.frozenQCCheck.findMany({where:{stageId:first.id}});await p.$executeRawUnsafe('ALTER TABLE "FrozenQCCheck" DISABLE TRIGGER immutable_history');
  try{await p.frozenQCCheck.deleteMany({where:{stageId:first.id}});await post(qc,qpath+'/measurements',measured('1.5')).expect(409);await post(qc,qpath+'/review',action()).expect(409);await next();}finally{for(const c of frozen)await p.frozenQCCheck.create({data:c});await p.$executeRawUnsafe('ALTER TABLE "FrozenQCCheck" ENABLE TRIGGER immutable_history');}
  const record=measured('9');inspection=qualityViewSchema.parse((await post(qc,qpath+'/measurements',record).expect(201)).body);await post(qc,qpath+'/measurements',record).expect(201);assert.equal(inspection.attempts[0]!.results[0]!.outcome,'FAIL');await next();await post(prod,qpath+'/review',action()).expect(403);await post(admin,qpath+'/review',action()).expect(403);
  const review=action();inspection=qualityViewSchema.parse((await post(qc,qpath+'/review',review).expect(200)).body);await post(qc,qpath+'/review',review).expect(200);assert.equal(inspection.status,'QC_FAILED');assert.equal(inspection.batchStatus,'ON_HOLD');const failed=inspection.attempts[0]!;const nc=failed.nonconformities[0]!;const disposition=qpath+'/nonconformities/'+nc.id+'/disposition';await next();
  await post(qc,qpath+'/measurements',measured('1.5')).expect(409);await post(prod,qpath+'/submit-rework',complete()).expect(409);for(const who of [prod,qc,admin])await post(who,disposition,{...action(),decision:'AUTHORIZE_REWORK',instructions:reason,retestInstructions:reason}).expect(403);await post(qa,disposition,{...action(),decision:'RESOLVE'}).expect(409);await post(qa,disposition,{...action(),decision:'AUTHORIZE_REWORK'}).expect(400);
  await post(qa,disposition,{...action(),decision:'HOLD'}).expect(200);await next();await post(qa,disposition,{...action(),decision:'AUTHORIZE_REWORK',instructions:reason,retestInstructions:reason}).expect(200);await post(qc,qpath+'/measurements',measured('1.5')).expect(409);await post(prod,qpath+'/submit-rework',complete()).expect(200);
  inspection=qualityViewSchema.parse((await view()).body);const retest=measured('1.5');const races=await Promise.all([post(qc,qpath+'/measurements',retest),post(qc,qpath+'/measurements',retest)]);assert.deepEqual(races.map(r=>r.status),[201,201]);await next();
  const decisions=await Promise.all([post(qc,qpath+'/review',action()),post(qc,qpath+'/review',action())]);assert.deepEqual(decisions.map(r=>r.status).sort(),[200,409]);inspection=qualityViewSchema.parse((await view()).body);assert.equal(inspection.status,'PASSED');assert.equal(inspection.batchStatus,'ON_HOLD');assert.equal(inspection.attempts.length,2);assert.equal(inspection.attempts[0]!.results[0]!.numericValue,'9');assert.equal(inspection.attempts[0]!.review!.outcome,'FAIL');assert.ok(inspection.attempts[1]!.reworkId);await next();
  await post(qa,disposition,{...action(),decision:'RESOLVE'}).expect(200);await post(prod,path+'/stages/'+second.id+'/start',action()).expect(200);
  await assert.rejects(()=>p.qCResult.updateMany({where:{attemptId:failed.id},data:{numericValue:'1.5'}}));await assert.rejects(()=>p.disposition.deleteMany({where:{nonconformityId:nc.id}}));
  const failureEvent=await p.outboxEvent.findUniqueOrThrow({where:{deduplicationKey:'orders:'+review.idempotencyKey}});assert.equal(failureEvent.eventType,'QC_FAILED');assert.ok(await p.notification.count({where:{eventId:failureEvent.id,recipientId:qa.id}}));assert.ok(await p.notification.count({where:{eventId:failureEvent.id,recipientId:prod.id}}));
  // Complete the second stage to prove a normal passing stage needs explicit review too.
  await post(prod,path+'/stages/'+second.id+'/submit',complete()).expect(200);const secondPath=`/quality/batches/${batchId}/stages/${second.id}`;inspection=qualityViewSchema.parse((await get(qc,secondPath).expect(200)).body);await post(qc,secondPath+'/measurements',measured('1.5')).expect(201);await post(qc,secondPath+'/review',action()).expect(200);assert.equal((await p.productionBatch.findUniqueOrThrow({where:{id:batchId}})).status,'AWAITING_QA');
 }finally{await app.close();}
}
