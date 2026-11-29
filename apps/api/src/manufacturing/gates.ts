import { ConflictException,ForbiddenException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { D,zero } from '../materials/calculation.js';
import { incomingPassed } from '../materials/incoming.js';
export const json=(value:unknown)=>JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
export async function assertNoProductionWork(tx:Prisma.TransactionClient,batchId:string,actorId:string){
 if(await tx.productionBatch.count({where:{id:batchId,createdById:actorId}})||await tx.stageExecution.count({where:{actorId,stage:{batchId}}})||await tx.auditEntry.count({where:{actorId,entityId:batchId,entityType:'ProductionBatch',action:{in:['BATCH_INITIALIZED','STAGE_STARTED','STAGE_SUBMITTED','REWORK_SUBMITTED','FINAL_PRODUCTION_RECORDED']}}}))throw new ForbiddenException('A production participant cannot independently review or release their own batch');
}
export async function materialState(tx:Prisma.TransactionClient,batchId:string){
 const request=await tx.materialRequest.findUnique({where:{batchId},include:{order:true,materialRequestLine_request:{include:{material:true,unit:true,stockReservation_requestLine:{include:{lot:true,rawStockMovement_reservation:true}}}}}});
 let ready=!!request?.sourceItemId&&['ACCEPTED','IN_PRODUCTION','PARTIALLY_SHIPPED','SHIPPED'].includes(request.order.status)&&request.status==='SUBMITTED'&&!!request.materialRequestLine_request.length;
 const materials=[];
 for(const line of request?.materialRequestLine_request??[]){let issued=zero();const lots=[];
  for(const reservation of line.stockReservation_requestLine.filter(r=>r.batchId===batchId&&r.status==='ISSUED')){
   const movement=reservation.rawStockMovement_reservation.find(m=>m.kind==='ISSUE'&&m.batchId===batchId&&m.quantityDelta.negated().eq(reservation.quantity));
   if(!movement||!await incomingPassed(tx,reservation.lotId))ready=false;
   issued=issued.plus(reservation.quantity.toFixed());lots.push({reference:reservation.lot.reference,quantity:reservation.quantity.toFixed(),issueReference:movement?.reference??null});
  }
  if(!issued.eq(line.quantity)||!line.material.active||line.material.demoOnly)ready=false;
  materials.push({lineId:line.id,material:line.material.name,unit:line.unit.code,required:line.quantity.toFixed(),issued:issued.toFixed(),lots});
 }
 return {ready,requestId:request?.id??null,materials};
}
export async function unresolved(tx:Prisma.TransactionClient,batchId:string){
 const entries=await tx.nonconformity.findMany({where:{blocking:true,attempt:{batchId}},include:{disposition_nonconformity:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1}}});
 return entries.filter(n=>n.disposition_nonconformity[0]?.kind!=='RESOLVE');
}
export async function inspectionPassed(tx:Prisma.TransactionClient,batchId:string,stageId:string|null){
 const checks=await tx.frozenQCCheck.findMany({where:{batchId,stageId,scope:stageId?'STAGE':'FINAL'},include:{sourceCheck:{include:{specification:{include:{qCCheckDefinition_specification:true}}}}}});
 const mandatory=checks.filter(c=>c.mandatory);
 if(!mandatory.length)return false;
 for(const c of checks){const s=c.sourceCheck.specification;
  if(s.status!=='APPROVED'||s.demoOnly||!s.approvedAt||!s.qaApprovedById||!s.productionApprovedById||s.qaApprovedById===s.productionApprovedById||s.scope!==(stageId?'STAGE':'FINAL')||c.specificationVersion!==s.version||c.requiredRole!=='QC_TECHNICIAN')return false;
  if(s.qCCheckDefinition_specification.some(source=>source.mandatory&&!checks.some(f=>f.sourceCheckId===source.id)))return false;
 }
 const attempt=await tx.qCAttempt.findFirst({where:{batchId,stageId,scope:stageId?'STAGE':'FINAL'},orderBy:{attemptNumber:'desc'},include:{qCResult_attempt:true,qCReview_attempt:{include:{reviewer:{include:{roleAssignment_user:{where:{revokedAt:null}}}}}}}});
 const review=attempt?.qCReview_attempt[0];
 if(!attempt||!review||review.outcome!=='PASS'||!review.reviewer.active||!review.reviewer.roleAssignment_user.some(r=>r.role==='QC_TECHNICIAN')||review.reviewer.roleAssignment_user.some(r=>r.role==='PRODUCTION'))return false;
 return mandatory.every(c=>{const r=attempt.qCResult_attempt.find(r=>r.checkId===c.id);if(!r||r.outcome!=='PASS')return false;
  if(c.kind==='QUALITATIVE')return !!c.expectedValue&&r.qualitativeValue===c.expectedValue;
  return r.numericValue!==null&&(c.lowerLimit!==null||c.upperLimit!==null)&&(c.lowerLimit===null||new D(r.numericValue.toFixed()).gte(c.lowerLimit.toFixed()))&&(c.upperLimit===null||new D(r.numericValue.toFixed()).lte(c.upperLimit.toFixed()));
 });
}
export async function priorStagesPassed(tx:Prisma.TransactionClient,batchId:string,sequence?:number){
 const stages=await tx.batchStage.findMany({where:{batchId,...(sequence===undefined?{}:{sequence:{lt:sequence}})}});
 for(const stage of stages){if(stage.status!=='PASSED')return false;
  if((stage.mandatoryQC||await tx.frozenQCCheck.count({where:{stageId:stage.id,mandatory:true}}))&&!await inspectionPassed(tx,batchId,stage.id))return false;
 }
 return true;
}
export async function assertBatchOpen(tx:Prisma.TransactionClient,batchId:string){
 const batch=await tx.productionBatch.findUnique({where:{id:batchId}});
 if(!batch?.initializedAt||['RELEASED','REJECTED','COMPLETED'].includes(batch.status))throw new ConflictException('Batch is not open for controlled execution');return batch;
}
