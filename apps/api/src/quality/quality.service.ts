import { BadRequestException,ConflictException,ForbiddenException,Inject,Injectable,NotFoundException } from '@nestjs/common';
import { qualityQueueSchema,qualityViewSchema,type QualityInspection,type DispositionInput,type BatchAction,type StageCompletion,type SessionUser,type TenantScope } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { orderRequest,type OrderTx } from '../orders/transaction.js';
import { ManufacturingService } from '../manufacturing/manufacturing.service.js';
import { assertBatchOpen,assertNoProductionWork,inspectionPassed,priorStagesPassed,unresolved,json } from '../manufacturing/gates.js';
import { checkView } from '../procurement/common.js';
import { tenantRecordScope } from '../auth/tenant.js';
import { D } from '../materials/calculation.js';
@Injectable()
export class QualityService {
 constructor(@Inject(DatabaseService) private readonly db:DatabaseService,@Inject(ManufacturingService) private readonly manufacturing:ManufacturingService){}
 private independent(actor:SessionUser){if(!actor.roles.includes('QC_TECHNICIAN')||actor.roles.includes('PRODUCTION'))throw new ForbiddenException('Independent QC Technician authority required; Production cannot inspect or approve mandatory QC');}
 async list(scope:TenantScope){const rows=await this.db.client.batchStage.findMany({where:{batch:{...tenantRecordScope(scope),initializedAt:{not:null}},status:{not:'WAITING'}},include:{batch:true},orderBy:[{batchId:'asc'},{sequence:'asc'}]});return qualityQueueSchema.parse(rows.map(s=>({batchId:s.batchId,stageId:s.id,reference:s.batch.reference,name:s.name,status:s.status,batchStatus:s.batch.status})));}
 async subject(tx:OrderTx,batchId:string,stageId:string){
  const batch=await assertBatchOpen(tx,batchId);const stage=await tx.batchStage.findFirst({where:{id:stageId,batchId},include:{sourceStage:{include:{qcSpecification:{include:{qCCheckDefinition_specification:true}}}},frozenQCCheck_stage:{include:{sourceCheck:true}}}});
  if(!stage)throw new NotFoundException('Batch stage not found');const spec=stage.sourceStage.qcSpecification;
  if(!spec||spec.scope!=='STAGE'||spec.status!=='APPROVED'||spec.demoOnly||!spec.approvedAt||!spec.qaApprovedById||!spec.productionApprovedById||spec.qaApprovedById===spec.productionApprovedById||!spec.qCCheckDefinition_specification.some(c=>c.mandatory))throw new ConflictException('Approved mandatory stage specification is missing or incomplete');
  if(stage.frozenQCCheck_stage.length!==spec.qCCheckDefinition_specification.length||spec.qCCheckDefinition_specification.some(c=>!stage.frozenQCCheck_stage.some(f=>f.sourceCheckId===c.id&&f.specificationVersion===spec.version)))throw new ConflictException('Frozen stage checklist is incomplete');
  return {batch,stage,checks:stage.frozenQCCheck_stage};
 }
 async latest(tx:OrderTx,batchId:string,stageId:string){return tx.qCAttempt.findFirst({where:{batchId,stageId,scope:'STAGE'},orderBy:{attemptNumber:'desc'},include:{qCReview_attempt:true,qCResult_attempt:true,nonconformity_attempt:{include:{disposition_nonconformity:{include:{reworkAuthorization_disposition:true},orderBy:[{createdAt:'desc'},{id:'desc'}]}}}}});}
 private authorization(attempt:Awaited<ReturnType<QualityService['latest']>>){const disposition=attempt?.nonconformity_attempt[0]?.disposition_nonconformity[0];return disposition?.kind==='AUTHORIZE_REWORK'?disposition.reworkAuthorization_disposition[0]:undefined;}
 async record(batchId:string,stageId:string,input:QualityInspection,actor:SessionUser,scope:TenantScope){
  this.independent(actor);
  await orderRequest(this.db.client,input.idempotencyKey,actor,'QC_RECORDED',{batchId,stageId,...input,tenant:tenantRecordScope(scope)},async(tx,hash)=>{
   await this.manufacturing.lock(tx,batchId,scope);await assertNoProductionWork(tx,batchId,actor.id);const {stage,checks}=await this.subject(tx,batchId,stageId);const previous=await this.latest(tx,batchId,stageId);
   if(!['AWAITING_QC','AWAITING_RETEST'].includes(stage.status)||!stage.completedAt)throw new ConflictException('Production must submit the stage before inspection');
   let reworkId:string|null=null;
   if(previous){const authorization=this.authorization(previous);if(stage.status!=='AWAITING_RETEST'||previous.qCReview_attempt[0]?.outcome!=='FAIL'||!authorization||!await tx.stageExecution.count({where:{stageId,kind:'REWORK',createdAt:{gte:authorization.createdAt}}}))throw new ConflictException('A new immutable attempt requires authorized completed rework and retest instructions');reworkId=authorization.id;}
   const observedAt=new Date(input.observedAt);if(observedAt<stage.completedAt||observedAt>new Date())throw new BadRequestException('Observation time must be between stage submission and now');
   const results=[];
   for(const c of checks){const r=input.results.find(r=>r.checkId===c.id);if(!r&&c.mandatory)throw new BadRequestException('Every mandatory frozen check requires measured evidence');if(!r)continue;if(r.methodReference!==c.methodReference)throw new BadRequestException('Use the exact frozen test method/reference');let pass=false;
    if(c.kind==='QUANTITATIVE'){if(r.numericValue===null||r.qualitativeValue!==null)throw new BadRequestException('Numeric check requires only a Decimal measurement');const v=new D(r.numericValue);pass=(c.lowerLimit!==null||c.upperLimit!==null)&&(c.lowerLimit===null||v.gte(c.lowerLimit.toFixed()))&&(c.upperLimit===null||v.lte(c.upperLimit.toFixed()));}
    else{if(r.qualitativeValue===null||r.numericValue!==null)throw new BadRequestException('Qualitative check requires only a text observation');pass=!!c.expectedValue&&r.qualitativeValue===c.expectedValue;}
    results.push({checkId:c.id,outcome:pass?'PASS' as const:'FAIL' as const,numericValue:r.numericValue,qualitativeValue:r.qualitativeValue,evidence:{methodReference:r.methodReference,reference:r.evidence,attachments:r.attachments}});
   }
   if(results.length!==input.results.length)throw new BadRequestException('Check does not belong to this inspection subject');
   const attempt=await tx.qCAttempt.create({data:{reference:'SQC-'+input.idempotencyKey,scope:'STAGE',batchId,stageId,attemptNumber:(previous?.attemptNumber??0)+1,sampleIdentity:input.sampleIdentity,instrumentReference:input.instrumentReference,observedAt,notes:input.reason,recordedById:actor.id,reworkId,qCResult_attempt:{create:results}}});
   await this.manufacturing.evidence(tx,batchId,actor,input,hash,'QC_RECORDED',{stageId,status:stage.status},{stageId,attemptId:attempt.id,status:stage.status},['QC_TECHNICIAN']);return batchId;
  });return this.detail(batchId,stageId,scope);
 }
 async refreshState(tx:OrderTx,batchId:string){const held=(await unresolved(tx,batchId)).length>0;const complete=await priorStagesPassed(tx,batchId);const status=held?'ON_HOLD':complete?'AWAITING_QA':'IN_PROGRESS';await tx.productionBatch.update({where:{id:batchId},data:{status,version:{increment:1}}});}
 async review(batchId:string,stageId:string,input:BatchAction,actor:SessionUser,scope:TenantScope){
  this.independent(actor);
  await orderRequest(this.db.client,input.idempotencyKey,actor,'QC_REVIEWED',{batchId,stageId,...input,tenant:tenantRecordScope(scope)},async(tx,hash)=>{
   await this.manufacturing.lock(tx,batchId,scope);await assertNoProductionWork(tx,batchId,actor.id);const {stage,checks}=await this.subject(tx,batchId,stageId);const a=await this.latest(tx,batchId,stageId);
   if(!['AWAITING_QC','AWAITING_RETEST'].includes(stage.status)||!a||a.qCReview_attempt.length)throw new ConflictException('An unreviewed submitted inspection is required');
   const mandatory=checks.filter(c=>c.mandatory);if(!mandatory.length||mandatory.some(c=>!a.qCResult_attempt.some(r=>r.checkId===c.id)))throw new ConflictException('Missing mandatory results block review');
   const passed=mandatory.every(c=>{const r=a.qCResult_attempt.find(r=>r.checkId===c.id)!;return r.outcome==='PASS'&&(c.kind==='QUALITATIVE'?r.qualitativeValue===c.expectedValue:r.numericValue!==null&&(c.lowerLimit!==null||c.upperLimit!==null)&&(c.lowerLimit===null||r.numericValue.gte(c.lowerLimit))&&(c.upperLimit===null||r.numericValue.lte(c.upperLimit)));});
   await tx.qCReview.create({data:{attemptId:a.id,reviewerId:actor.id,outcome:passed?'PASS':'FAIL',reason:input.reason}});
   if(!passed)await tx.nonconformity.create({data:{reference:'NC-'+input.idempotencyKey,attemptId:a.id,raisedById:actor.id,description:input.reason,blocking:true}});
   await tx.batchStage.update({where:{id:stageId},data:{status:passed?'PASSED':'QC_FAILED',version:{increment:1}}});await this.refreshState(tx,batchId);
   await this.manufacturing.evidence(tx,batchId,actor,input,hash,passed?'QC_PASSED':'QC_FAILED',{stageId,status:stage.status},{stageId,attemptId:a.id,outcome:passed?'PASS':'FAIL'},passed?['PRODUCTION']:['PRODUCTION','QA_MANAGER']);return batchId;
  });return this.detail(batchId,stageId,scope);
 }
 async disposition(batchId:string,stageId:string,nonconformityId:string,input:DispositionInput,actor:SessionUser,scope:TenantScope){
  if(!actor.roles.includes('QA_MANAGER')||actor.roles.includes('PRODUCTION'))throw new ForbiddenException('Independent QA Manager disposition required');
  await orderRequest(this.db.client,input.idempotencyKey,actor,'QC_DISPOSITION',{batchId,stageId,nonconformityId,...input,tenant:tenantRecordScope(scope)},async(tx,hash)=>{
   await this.manufacturing.lock(tx,batchId,scope);const {stage}=await this.subject(tx,batchId,stageId);const n=await tx.nonconformity.findFirst({where:{id:nonconformityId,blocking:true,attempt:{batchId,stageId,scope:'STAGE'}},include:{attempt:true,disposition_nonconformity:{orderBy:[{createdAt:'desc'},{id:'desc'}]}}});
   if(!n||n.disposition_nonconformity[0]?.kind==='RESOLVE')throw new ConflictException('An unresolved nonconformity for this stage is required');
   const latest=await this.latest(tx,batchId,stageId);
   if(input.decision==='RESOLVE'){
    if(!latest?.reworkId||latest.attemptNumber<=n.attempt.attemptNumber||!await inspectionPassed(tx,batchId,stageId))throw new ConflictException('Resolution requires a subsequent authorized completed retest with a reviewed pass');
   }else if(!['QC_FAILED','ON_HOLD'].includes(stage.status)||latest?.id!==n.attemptId)throw new ConflictException('Disposition requires the latest failed inspection');
   const d=await tx.disposition.create({data:{nonconformityId,authorizedById:actor.id,kind:input.decision,reason:input.reason,instructions:input.instructions}});
   if(input.decision==='AUTHORIZE_REWORK')await tx.reworkAuthorization.create({data:{reference:'RW-'+input.idempotencyKey,batchId,dispositionId:d.id,instructions:input.instructions!,retestInstructions:input.retestInstructions!}});
   if(input.decision==='REJECT')await tx.productionBatch.update({where:{id:batchId},data:{status:'REJECTED',version:{increment:1}}});
   else if(input.decision==='RESOLVE')await this.refreshState(tx,batchId);
   else{await tx.batchStage.update({where:{id:stageId},data:{status:input.decision==='AUTHORIZE_REWORK'?'REWORK':'ON_HOLD',version:{increment:1}}});await tx.productionBatch.update({where:{id:batchId},data:{status:'ON_HOLD',version:{increment:1}}});}
   await this.manufacturing.evidence(tx,batchId,actor,input,hash,'QC_DISPOSITION',{stageId,status:stage.status},{stageId,nonconformityId,dispositionId:d.id,decision:input.decision},['PRODUCTION','QC_TECHNICIAN','QA_MANAGER']);return batchId;
  });return this.detail(batchId,stageId,scope);
 }
 async submitRework(batchId:string,stageId:string,input:StageCompletion,actor:SessionUser,scope:TenantScope){
  await orderRequest(this.db.client,input.idempotencyKey,actor,'REWORK_SUBMITTED',{batchId,stageId,...input,tenant:tenantRecordScope(scope)},async(tx,hash)=>{
   await this.manufacturing.lock(tx,batchId,scope);const {stage}=await this.subject(tx,batchId,stageId);if(!actor.roles.includes(stage.requiredRole))throw new ForbiddenException('Frozen operator role required');const latest=await this.latest(tx,batchId,stageId);const authorization=this.authorization(latest);
   if(stage.status!=='REWORK'||!authorization)throw new ConflictException('QA-authorized rework is required');const completedAt=new Date(input.completedAt);if(completedAt<authorization.createdAt||completedAt>new Date())throw new BadRequestException('Rework completion must be between authorization and now');
   await tx.stageExecution.create({data:{stageId,actorId:actor.id,idempotencyKey:input.idempotencyKey,kind:'REWORK',operator:input.operator,quantity:input.quantity,measurements:json(input.measurements),deviations:input.deviations,reason:input.reason,completedAt}});await tx.batchStage.update({where:{id:stageId},data:{status:'AWAITING_RETEST',completedAt,version:{increment:1}}});await tx.productionBatch.update({where:{id:batchId},data:{version:{increment:1}}});
   await this.manufacturing.evidence(tx,batchId,actor,input,hash,'REWORK_SUBMITTED',{stageId,status:stage.status},{stageId,status:'AWAITING_RETEST',reworkId:authorization.id},['QC_TECHNICIAN','QA_MANAGER']);return batchId;
  });return this.detail(batchId,stageId,scope);
 }
 async detail(batchId:string,stageId:string,scope:TenantScope,transaction?:OrderTx){const read=async(tx:OrderTx)=>{
  const b=await tx.productionBatch.findFirst({where:{id:batchId,...tenantRecordScope(scope)}});if(!b?.initializedAt)throw new NotFoundException('Initialized inspection subject not found');const s=await tx.batchStage.findFirst({where:{id:stageId,batchId},include:{frozenQCCheck_stage:{include:{unit:true}}}});if(!b?.initializedAt||!s)throw new NotFoundException('Initialized inspection subject not found');
  const attempts=await tx.qCAttempt.findMany({where:{batchId,stageId,scope:'STAGE'},orderBy:{attemptNumber:'asc'},include:{recordedBy:true,qCResult_attempt:true,qCReview_attempt:{include:{reviewer:true}},nonconformity_attempt:{include:{disposition_nonconformity:{include:{authorizedBy:true,reworkAuthorization_disposition:true},orderBy:[{createdAt:'desc'},{id:'desc'}]}}}}});
  const latest=attempts.at(-1);const closed=['RELEASED','REJECTED','COMPLETED'].includes(b.status);return qualityViewSchema.parse({batchId,stageId,reference:b.reference,name:s.name,status:s.status,batchStatus:b.status,canRecord:!closed&&['AWAITING_QC','AWAITING_RETEST'].includes(s.status)&&(!latest||latest.qCReview_attempt[0]?.outcome==='FAIL'),canReview:!closed&&['AWAITING_QC','AWAITING_RETEST'].includes(s.status)&&!!latest&&!latest.qCReview_attempt.length,canSubmitRework:!closed&&s.status==='REWORK',checks:s.frozenQCCheck_stage.map(c=>({...checkView(c),sourceCheckId:c.sourceCheckId,specificationVersion:c.specificationVersion,unitCode:c.unit?.code??null})),attempts:attempts.map(a=>({id:a.id,reference:a.reference,attemptNumber:a.attemptNumber,sampleIdentity:a.sampleIdentity,instrumentReference:a.instrumentReference,observedAt:a.observedAt.toISOString(),recordedBy:a.recordedBy.displayName,notes:a.notes,reworkId:a.reworkId,results:a.qCResult_attempt.map(r=>({checkId:r.checkId,outcome:r.outcome,numericValue:r.numericValue?.toFixed()??null,qualitativeValue:r.qualitativeValue,evidence:r.evidence})),review:a.qCReview_attempt[0]?{outcome:a.qCReview_attempt[0].outcome,actor:a.qCReview_attempt[0].reviewer.displayName,createdAt:a.qCReview_attempt[0].createdAt.toISOString(),reason:a.qCReview_attempt[0].reason}:null,nonconformities:a.nonconformity_attempt.map(n=>({id:n.id,reference:n.reference,description:n.description,resolved:n.disposition_nonconformity[0]?.kind==='RESOLVE',dispositions:n.disposition_nonconformity.map(d=>({id:d.id,kind:d.kind,reason:d.reason,instructions:d.instructions,actor:d.authorizedBy.displayName,createdAt:d.createdAt.toISOString(),rework:d.reworkAuthorization_disposition[0]?{id:d.reworkAuthorization_disposition[0].id,instructions:d.reworkAuthorization_disposition[0].instructions,retestInstructions:d.reworkAuthorization_disposition[0].retestInstructions}:null}))}))}))});
 };return transaction?read(transaction):this.db.client.$transaction(read,{isolationLevel:'RepeatableRead',timeout:15000});}
}
