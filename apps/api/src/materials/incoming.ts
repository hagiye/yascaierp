import type { Prisma } from '../generated/prisma/client.js';
// A released label alone is insufficient: require reviewed, complete incoming evidence.
export async function incomingPassed(tx:Prisma.TransactionClient,lotId:string){
 const lot=await tx.rawMaterialLot.findUniqueOrThrow({where:{id:lotId},include:{material:true,frozenChecks:{include:{sourceCheck:{include:{specification:{include:{qCCheckDefinition_specification:true}}}}}},qCAttempt_rawLot:{orderBy:[{attemptNumber:'desc'},{createdAt:'desc'}],take:1,include:{qCResult_attempt:true,qCReview_attempt:{include:{reviewer:{include:{roleAssignment_user:true}}}},nonconformity_attempt:true}}}});
 if(lot.status!=='RELEASED'||!lot.material.active||lot.material.demoOnly||lot.unitId!==lot.material.unitId)return false;
 const attempt=lot.qCAttempt_rawLot[0];const review=attempt?.qCReview_attempt[0];
 if(lot.incomingWorkflowVersion===1){
  const tasks=await tx.incomingInspectionTask.findMany({where:{lotId}});
  if(!lot.acceptedQuantity?.gt(0)||!tasks.some(t=>t.kind==='PHYSICAL'&&t.outcome==='PASS')||!tasks.some(t=>t.kind==='LABORATORY'&&t.outcome==='PASS')||attempt?.recordedById===review?.reviewerId)return false;
 }
 if(!attempt || attempt.scope!=='INCOMING' || !review || review.outcome!=='PASS' || !review.reviewer.active || !review.reviewer.roleAssignment_user.some(r=>r.role==='QC_TECHNICIAN' && !r.revokedAt) || review.reviewer.roleAssignment_user.some(r=>r.role==='PRODUCTION' && !r.revokedAt) || attempt.nonconformity_attempt.some(n=>n.blocking))return false;
 const mandatory=lot.frozenChecks.filter(c=>c.mandatory);
 // Until the later disposition workflow exists, any blocking incoming NC holds stock.
 if(await tx.nonconformity.count({where:{blocking:true,attempt:{rawLotId:lotId}}}))return false;
 if(!mandatory.length)return false;
 for(const c of lot.frozenChecks){
  const spec=c.sourceCheck.specification;
  if(spec.status!=='APPROVED'||spec.demoOnly||spec.scope!=='INCOMING'||!spec.qaApprovedById||!spec.productionApprovedById||!spec.approvedAt||spec.qaApprovedById===spec.productionApprovedById)return false;
  if(spec.qCCheckDefinition_specification.some(s=>s.mandatory&&!lot.frozenChecks.some(f=>f.sourceCheckId===s.id)))return false;
 }
 for(const check of mandatory){const result=attempt.qCResult_attempt.find(r=>r.checkId===check.id);
  if(!result||result.outcome!=='PASS')return false;
  if(check.kind==='QUANTITATIVE' && (!result.numericValue || (check.lowerLimit===null&&check.upperLimit===null) || (check.lowerLimit!==null&&result.numericValue.lt(check.lowerLimit)) || (check.upperLimit!==null&&result.numericValue.gt(check.upperLimit))))return false;
  if(check.kind==='QUALITATIVE' && (!check.expectedValue||result.qualitativeValue!==check.expectedValue))return false;
 }
 return true;
}
