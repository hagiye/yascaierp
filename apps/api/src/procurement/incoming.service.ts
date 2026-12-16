import { BadRequestException,ConflictException,ForbiddenException,Inject,Injectable,NotFoundException } from '@nestjs/common';
import { incomingLotViewSchema,incomingSpecViewSchema,incomingOptionsSchema,type IncomingPhysical,type IncomingInspection,type IncomingReview,type IncomingSpecInput,type IncomingSpecAction,type SessionUser,type Role,type TenantScope } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { orderRequest,type OrderTx } from '../orders/transaction.js';
import { OrderNotifications } from '../orders/notifications.js';
import { validateChecks } from '../catalog/validation.js';
import { D } from '../materials/calculation.js';
import { named,checkView,approvedIncoming } from './common.js';
@Injectable()
export class IncomingService {
 constructor(@Inject(DatabaseService) private readonly db:DatabaseService,@Inject(OrderNotifications) private readonly events:OrderNotifications){}
 private async evidence(tx:OrderTx,id:string,entityType:string,actor:SessionUser,input:{idempotencyKey:string;reason:string},hash:string,action:string,roles:Role[],current:object,prior:object={}){
  await tx.auditEntry.create({data:{actorId:actor.id,action,entityType,entityId:id,priorState:prior,currentState:current,reason:input.reason}});await this.events.publishWorkflow(tx,{id,entityType,actorId:actor.id,key:input.idempotencyKey,requestHash:hash,action,reason:input.reason,roles,link:entityType==='QCSpecification'?'/incoming-qc/specifications/'+id:'/incoming-qc/lots/'+id});
 }
 async options(){const [materials,units]=await Promise.all([this.db.client.rawMaterial.findMany({where:{active:true},orderBy:{code:'asc'}}),this.db.client.unit.findMany({orderBy:{code:'asc'}})]);return incomingOptionsSchema.parse({materials:materials.map(m=>({...named(m),unitId:m.unitId})),units:units.map(named)});}
 async specifications(){return Promise.all((await this.db.client.qCSpecification.findMany({where:{scope:'INCOMING'},orderBy:[{code:'asc'},{version:'desc'}]})).map(s=>this.specification(s.id)));}
 async specification(id:string){
  const s=await this.db.client.qCSpecification.findUnique({where:{id},include:{material:true,qCCheckDefinition_specification:true,reviews:{include:{actor:true},orderBy:{createdAt:'asc'}}}});if(!s||s.scope!=='INCOMING'||!s.material)throw new NotFoundException('Incoming specification not found');
  return incomingSpecViewSchema.parse({id:s.id,material:named(s.material),code:s.code,version:s.version,status:s.status,demoOnly:s.demoOnly,qaApprovedById:s.qaApprovedById,productionApprovedById:s.productionApprovedById,checks:s.qCCheckDefinition_specification.map(checkView),reviews:s.reviews.map(r=>({id:r.id,role:r.reviewerRole,actor:r.actor.displayName,decision:r.decision,reason:r.reason,evidenceReference:r.evidenceReference}))});
 }
 async createSpecification(input:IncomingSpecInput,actor:SessionUser){
  const id=await orderRequest(this.db.client,input.idempotencyKey,actor,'INCOMING_SPEC_CREATED',input,async(tx,hash)=>{
   await tx.$queryRaw`SELECT id FROM "RawMaterial" WHERE id=${input.materialId}::uuid FOR UPDATE`;const m=await tx.rawMaterial.findUnique({where:{id:input.materialId}});if(!m?.active||(!input.demoOnly&&m.demoOnly))throw new BadRequestException('Choose an active material; demo materials cannot use real specifications');
   validateChecks({idempotencyKey:input.idempotencyKey,code:input.code,scope:'STAGE',demoOnly:input.demoOnly,checks:input.checks});
   for(const c of input.checks)if(c.unitId&&!await tx.unit.findUnique({where:{id:c.unitId}}))throw new BadRequestException('Measurement unit not found');
   const last=await tx.qCSpecification.aggregate({where:{materialId:m.id,scope:'INCOMING',code:input.code},_max:{version:true}});
   const s=await tx.qCSpecification.create({data:{materialId:m.id,code:input.code,scope:'INCOMING',version:(last._max.version??0)+1,demoOnly:input.demoOnly,createdById:actor.id,qCCheckDefinition_specification:{create:input.checks}}});
   await this.evidence(tx,s.id,'QCSpecification',actor,input,hash,'INCOMING_SPEC_CHANGED',['PRODUCTION','QA_MANAGER'],{status:'DRAFT',version:s.version,demoOnly:s.demoOnly});return s.id;
  });return this.specification(id);
 }
 async reviewSpecification(id:string,action:'submit'|'approve-production'|'approve-qa'|'reject',input:IncomingSpecAction,actor:SessionUser){
  await orderRequest(this.db.client,input.idempotencyKey,actor,'INCOMING_SPEC_'+action,{id,action,...input},async(tx,hash)=>{
   await tx.$queryRaw`SELECT id FROM "QCSpecification" WHERE id=${id}::uuid FOR UPDATE`;const s=await tx.qCSpecification.findUnique({where:{id},include:{qCCheckDefinition_specification:true,material:true,reviews:true}});
   if(!s||s.scope!=='INCOMING')throw new NotFoundException('Incoming specification not found');if(s.demoOnly||!s.material?.active||s.material.demoOnly)throw new ConflictException('DEMO/UNAPPROVED or inactive definitions cannot authorize incoming stock');
   if(action==='submit'){
    if(s.status!=='DRAFT')throw new ConflictException('Only a draft can be submitted');
    validateChecks({idempotencyKey:input.idempotencyKey,code:s.code,scope:'STAGE',demoOnly:false,checks:s.qCCheckDefinition_specification.map(c=>({...checkView(c),requiredRole:'QC_TECHNICIAN' as const,kind:c.kind}))});
    await tx.qCSpecification.update({where:{id},data:{status:'IN_REVIEW'}});
   }else{
    if(s.status!=='IN_REVIEW'||!input.evidenceReference)throw new ConflictException('Review requires an in-review specification and sign-off evidence');
    const role:Role=action==='approve-production'?'PRODUCTION':action==='approve-qa'?'QA_MANAGER':actor.roles.includes('QA_MANAGER')?'QA_MANAGER':'PRODUCTION';if(!actor.roles.includes(role))throw new ForbiddenException('Department reviewer required');
    if(s.reviews.some(r=>r.reviewerRole===role||r.actorId===actor.id))throw new ForbiddenException('Independent QA and Production reviewers required');
    await tx.definitionReview.create({data:{kind:'QC',specificationId:id,actorId:actor.id,reviewerRole:role,decision:action==='reject'?'REJECTED':'APPROVED',reason:input.reason,evidenceReference:input.evidenceReference,idempotencyKey:input.idempotencyKey}});
    const qa=role==='QA_MANAGER'?actor.id:s.qaApprovedById;const production=role==='PRODUCTION'?actor.id:s.productionApprovedById;
    await tx.qCSpecification.update({where:{id},data:action==='reject'?{status:'REJECTED'}:{qaApprovedById:qa,productionApprovedById:production,status:qa&&production?'APPROVED':'IN_REVIEW',approvedAt:qa&&production?new Date():null}});
   }
   const updated=await tx.qCSpecification.findUniqueOrThrow({where:{id}});
   await this.evidence(tx,id,'QCSpecification',actor,input,hash,'INCOMING_SPEC_CHANGED',['PRODUCTION','QA_MANAGER'],{action,status:updated.status,qaApprovedById:updated.qaApprovedById,productionApprovedById:updated.productionApprovedById},{status:s.status});return id;
  });return this.specification(id);
 }
 async lots(scope:TenantScope){const lots=await this.db.client.rawMaterialLot.findMany({where:{incomingSpecificationId:{not:null},companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},orderBy:{createdAt:'desc'},include:{material:true}});return lots.map(l=>({id:l.id,reference:l.reference,status:l.status,material:l.material.name}));}
 async lot(id:string,scope:TenantScope){
  const l=await this.db.client.rawMaterialLot.findFirst({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{inspectionTasks:{include:{completedBy:true}},material:true,unit:true,receiptLine:{include:{purchaseLine:true,receipt:true}},frozenChecks:true,qCAttempt_rawLot:{include:{recordedBy:true,qCResult_attempt:true,qCReview_attempt:{include:{reviewer:true}},nonconformity_attempt:true},orderBy:{attemptNumber:'asc'}}}});if(!l?.incomingSpecificationId)throw new NotFoundException('Managed incoming lot not found');
  return incomingLotViewSchema.parse({incomingWorkflowVersion:l.incomingWorkflowVersion,acceptedQuantity:l.acceptedQuantity?.toFixed()??null,rejectedQuantity:l.rejectedQuantity?.toFixed()??null,heldQuantity:l.receivedQuantity.minus(l.acceptedQuantity??(l.status==='RELEASED'?l.receivedQuantity:'0')).minus(l.rejectedQuantity??'0').toFixed(),inspectionTasks:l.inspectionTasks.map(t=>({id:t.id,kind:t.kind,outcome:t.outcome,location:t.location,reason:t.reason,evidence:t.evidence,completedAt:t.completedAt?.toISOString()??null,completedById:t.completedById,completedBy:t.completedBy?.displayName??null})),id:l.id,reference:l.reference,status:l.status,material:named(l.material),unit:named(l.unit),quantity:l.receivedQuantity.toFixed(),purchaseRequestId:l.receiptLine.purchaseLine.requestId,receiptReference:l.receiptLine.receipt.reference,specificationId:l.incomingSpecificationId,checks:l.frozenChecks.map(c=>({...checkView(c),sourceCheckId:c.sourceCheckId})),attempts:l.qCAttempt_rawLot.map(a=>({id:a.id,reference:a.reference,sampleIdentity:a.sampleIdentity,instrumentReference:a.instrumentReference,observedAt:a.observedAt.toISOString(),recordedById:a.recordedById,recordedBy:a.recordedBy.displayName,results:a.qCResult_attempt.map(r=>({checkId:r.checkId,outcome:r.outcome,numericValue:r.numericValue?.toFixed()??null,qualitativeValue:r.qualitativeValue,evidence:r.evidence})),review:a.qCReview_attempt[0]?{outcome:a.qCReview_attempt[0].outcome,reviewer:a.qCReview_attempt[0].reviewer.displayName,reason:a.qCReview_attempt[0].reason}:null,nonconformities:a.nonconformity_attempt.map(n=>({id:n.id,reference:n.reference,description:n.description}))}))});
 }
 async physical(id:string,input:IncomingPhysical,actor:SessionUser,scope:TenantScope){
  if(!actor.roles.includes('STORE')||actor.roles.includes('PRODUCTION'))throw new ForbiddenException('Store receiving authority independent of Production is required');
  await orderRequest(this.db.client,input.idempotencyKey,actor,'INCOMING_PHYSICAL_RECORDED',{id,...input},async(tx,hash)=>{
   await tx.$queryRaw`SELECT id FROM "RawMaterialLot" WHERE id=${id}::uuid FOR UPDATE`;
   const lot=await tx.rawMaterialLot.findFirst({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{inspectionTasks:true,receiptLine:{include:{receipt:true}}}});
   const task=lot?.inspectionTasks.find(t=>t.kind==='PHYSICAL');
   if(!lot||lot.incomingWorkflowVersion!==1||lot.status!=='QUARANTINED'||task?.outcome!=='PENDING')throw new ConflictException('Pending physical inspection of a controlled quarantined receipt required');
   if(Date.parse(input.observedAt)>Date.now()||Date.parse(input.observedAt)<lot.receiptLine.receipt.receivedAt.getTime())throw new BadRequestException('Physical inspection time must be between receipt and now');
   const passed=input.packagingIntact&&input.identityMatches&&input.noVisibleContamination&&input.quantityVerified&&input.storageSuitable;
   await tx.incomingInspectionTask.update({where:{id:task.id},data:{outcome:passed?'PASS':'FAIL',completedById:actor.id,completedAt:new Date(input.observedAt),location:input.location,reason:input.reason,evidence:{reference:input.evidenceReference,packagingIntact:input.packagingIntact,identityMatches:input.identityMatches,noVisibleContamination:input.noVisibleContamination,quantityVerified:input.quantityVerified,storageSuitable:input.storageSuitable}}});
   await this.evidence(tx,id,'RawMaterialLot',actor,input,hash,passed?'INCOMING_PHYSICAL_PASSED':'INCOMING_PHYSICAL_FAILED',passed?['QC_TECHNICIAN']:['QA_MANAGER','PROCUREMENT'],{taskId:task.id,outcome:passed?'PASS':'FAIL',location:input.location},{outcome:'PENDING'});return id;
  });return this.lot(id,scope);
 }
 private independent(actor:SessionUser){if(actor.roles.includes('PRODUCTION')||!actor.roles.includes('QC_TECHNICIAN'))throw new ForbiddenException('An independent QC Technician must inspect and review incoming stock');}
 async record(id:string,input:IncomingInspection,actor:SessionUser,scope:TenantScope){
  this.independent(actor);
  await orderRequest(this.db.client,input.idempotencyKey,actor,'INCOMING_QC_RECORDED',{id,...input},async(tx,hash)=>{
   await tx.$queryRaw`SELECT id FROM "RawMaterialLot" WHERE id=${id}::uuid FOR UPDATE`;const lot=await tx.rawMaterialLot.findFirst({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{inspectionTasks:true,frozenChecks:true,qCAttempt_rawLot:true,receiptLine:{include:{receipt:true}}}});
   if(!lot?.incomingSpecificationId||lot.status!=='QUARANTINED'||lot.qCAttempt_rawLot.length)throw new ConflictException('An uninspected quarantined received lot is required; failed evidence cannot be replaced');
   if(lot.incomingWorkflowVersion===1&&!lot.inspectionTasks.some(t=>t.kind==='PHYSICAL'&&t.outcome==='PASS'))throw new ConflictException('Passing physical receiving inspection is required before laboratory testing');
   if(Date.parse(input.observedAt)>Date.now()||Date.parse(input.observedAt)<lot.receiptLine.receipt.receivedAt.getTime())throw new BadRequestException('Inspection time must be between actual receipt and now');
   const physical=lot.inspectionTasks.find(t=>t.kind==='PHYSICAL');if(lot.incomingWorkflowVersion===1&&physical?.completedAt&&Date.parse(input.observedAt)<physical.completedAt.getTime())throw new BadRequestException('Laboratory sampling cannot precede physical inspection');
   const spec=await approvedIncoming(tx,lot.incomingSpecificationId,lot.materialId);if(spec.qCCheckDefinition_specification.length!==lot.frozenChecks.length)throw new ConflictException('Frozen incoming criteria are incomplete');
   const results=[];
   for(const check of lot.frozenChecks){const r=input.results.find(r=>r.checkId===check.id);if(check.mandatory&&!r)throw new BadRequestException('All mandatory incoming measurements are required');if(!r)continue;let pass=false;
    if(check.kind==='QUANTITATIVE'){if(r.numericValue===null||r.qualitativeValue!==null)throw new BadRequestException('Numeric checks require only a decimal measurement');const v=new D(r.numericValue);pass=(check.lowerLimit!==null||check.upperLimit!==null)&&(check.lowerLimit===null||v.gte(check.lowerLimit.toFixed()))&&(check.upperLimit===null||v.lte(check.upperLimit.toFixed()));}
    else{if(r.qualitativeValue===null||r.numericValue!==null)throw new BadRequestException('Qualitative checks require only a text observation');pass=!!check.expectedValue&&r.qualitativeValue===check.expectedValue;}
    results.push({checkId:check.id,outcome:pass?'PASS' as const:'FAIL' as const,numericValue:r.numericValue,qualitativeValue:r.qualitativeValue,evidence:{reference:r.evidence}});
   }
   if(results.length!==input.results.length)throw new BadRequestException('Check does not belong to this lot');
   const attempt=await tx.qCAttempt.create({data:{reference:'IQC-'+input.idempotencyKey,rawLotId:id,scope:'INCOMING',attemptNumber:1,sampleIdentity:input.sampleIdentity,instrumentReference:input.instrumentReference,observedAt:new Date(input.observedAt),notes:input.reason,recordedById:actor.id,qCResult_attempt:{create:results}}});
   // Recording never releases stock; a separate explicit reviewer action is required.
   await this.evidence(tx,id,'RawMaterialLot',actor,input,hash,'INCOMING_QC_RECORDED',['QC_TECHNICIAN'],{attemptId:attempt.id,status:'QUARANTINED'});return id;
  });return this.lot(id,scope);
 }
 async review(id:string,input:IncomingReview,actor:SessionUser,scope:TenantScope){
  this.independent(actor);
  await orderRequest(this.db.client,input.idempotencyKey,actor,'INCOMING_QC_REVIEW',{id,...input},async(tx,hash)=>{
   await tx.$queryRaw`SELECT id FROM "RawMaterialLot" WHERE id=${id}::uuid FOR UPDATE`;const lot=await tx.rawMaterialLot.findFirst({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{inspectionTasks:true,frozenChecks:true,qCAttempt_rawLot:{include:{qCResult_attempt:true,qCReview_attempt:true}},material:true}});
   if(!lot?.incomingSpecificationId||lot.status!=='QUARANTINED'||lot.qCAttempt_rawLot.length!==1)throw new ConflictException('Recorded incoming measurements are required');
   if(!lot.material.active||lot.material.demoOnly)throw new ConflictException('Material is not eligible');await approvedIncoming(tx,lot.incomingSpecificationId,lot.materialId);
   const a=lot.qCAttempt_rawLot[0]!;if(a.qCReview_attempt.length)throw new ConflictException('Incoming review is immutable; no force pass or replacement');
   if(lot.incomingWorkflowVersion===1){if(a.recordedById===actor.id)throw new ForbiddenException('A different QC reviewer must confirm the laboratory results');if(!lot.inspectionTasks.some(t=>t.kind==='PHYSICAL'&&t.outcome==='PASS'))throw new ConflictException('Passing physical inspection required');}
   const required=lot.frozenChecks.filter(c=>c.mandatory);if(!required.length||required.some(c=>!a.qCResult_attempt.some(r=>r.checkId===c.id)))throw new ConflictException('Mandatory results are incomplete');
   const passed=required.every(c=>a.qCResult_attempt.some(r=>r.checkId===c.id&&r.outcome==='PASS'));
   if(lot.incomingWorkflowVersion===0&&(input.acceptedQuantity!==undefined||input.rejectedQuantity!==undefined))throw new BadRequestException('Legacy receipts retain their original whole-lot review; quantity disposition requires a new controlled receipt');
   const accepted=new D(input.acceptedQuantity??(lot.incomingWorkflowVersion===1?'0':passed?lot.receivedQuantity.toFixed():'0'));const rejected=new D(input.rejectedQuantity??'0');
   if(lot.incomingWorkflowVersion===1&&(input.acceptedQuantity===undefined||input.rejectedQuantity===undefined))throw new BadRequestException('Explicit accepted and rejected quantities are required; the remainder stays held');
   if(accepted.plus(rejected).gt(lot.receivedQuantity)||(!passed&&accepted.gt(0)))throw new ConflictException('Disposition exceeds receipt or attempts to release failed laboratory stock');
   await tx.qCReview.create({data:{attemptId:a.id,reviewerId:actor.id,outcome:passed?'PASS':'FAIL',reason:input.reason}});
   if(!passed)await tx.nonconformity.create({data:{reference:'NC-'+input.idempotencyKey,attemptId:a.id,raisedById:actor.id,description:input.reason,blocking:true}});
   const released=passed&&accepted.gt(0);
   if(lot.incomingWorkflowVersion===1){await tx.incomingInspectionTask.update({where:{lotId_kind:{lotId:id,kind:'LABORATORY'}},data:{outcome:passed?'PASS':'FAIL',completedById:actor.id,completedAt:new Date(),reason:input.reason,evidence:{attemptId:a.id,acceptedQuantity:accepted.toFixed(),rejectedQuantity:rejected.toFixed(),heldQuantity:lot.receivedQuantity.minus(accepted).minus(rejected).toFixed()}}});}
   if(passed&&accepted.lt(lot.receivedQuantity))await tx.nonconformity.create({data:{reference:'NC-PARTIAL-'+input.idempotencyKey,attemptId:a.id,raisedById:actor.id,description:'Restricted incoming quantity: '+input.reason,blocking:false}});
   await tx.rawMaterialLot.update({where:{id},data:{status:released?'RELEASED':'QUARANTINED',...(lot.incomingWorkflowVersion===1?{acceptedQuantity:accepted.toFixed(),rejectedQuantity:rejected.toFixed()}:{}),version:{increment:1}}});
   await this.evidence(tx,id,'RawMaterialLot',actor,input,hash,passed?'INCOMING_QC_PASSED':'INCOMING_QC_FAILED',passed?['STORE','PRODUCTION']:['QA_MANAGER','PROCUREMENT'],{attemptId:a.id,status:released?'RELEASED':'QUARANTINED',acceptedQuantity:accepted.toFixed(),rejectedQuantity:rejected.toFixed(),heldQuantity:lot.receivedQuantity.minus(accepted).minus(rejected).toFixed()},{status:'QUARANTINED'});return id;
  });return this.lot(id,scope);
 }
}
