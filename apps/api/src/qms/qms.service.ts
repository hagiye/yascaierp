import { BadRequestException,ConflictException,ForbiddenException,Inject,Injectable,NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { qmsCommandSchema,qmsSnapshotSchema,qmsTraceResultSchema,type QmsCommand,type QmsTrace,type SessionUser } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { OrderNotifications } from '../orders/notifications.js';
import { approvedDocument,calibrationCovers,qaAuthority,requireCompleteInvestigations } from './rules.js';
type Tx=Prisma.TransactionClient;
const json=(value:unknown)=>JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const day=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Nairobi'});
@Injectable()
export class QmsService {
 constructor(@Inject(DatabaseService) private readonly db:DatabaseService,@Inject(OrderNotifications) private readonly events:OrderNotifications){}
 async snapshot(){return this.db.client.$transaction(async tx=>{
  const [documents,capas,investigations,recalls,history]=await Promise.all([tx.qualityDocument.findMany({include:{decisions:true},orderBy:{createdAt:'desc'}}),tx.capaRecord.findMany({orderBy:{createdAt:'desc'}}),tx.complaintInvestigation.findMany({orderBy:{dueAt:'asc'}}),tx.recallCase.findMany({orderBy:{createdAt:'desc'}}),tx.auditEntry.findMany({where:{entityType:'QualityManagement'},orderBy:{createdAt:'desc'}})]);
  return qmsSnapshotSchema.parse(json({documents:documents.map(d=>{const body=d.body as {validUntil?:string;expiresOn?:string;outcome?:string};let status=d.decisions.some(v=>v.decision==='WITHDRAW')?'WITHDRAWN':approvedDocument(d)?'APPROVED':'DRAFT';if(status==='APPROVED'&&(body.validUntil??body.expiresOn??'9999')<=day())status='EXPIRED';if(status==='APPROVED'&&d.kind==='CALIBRATION'&&body.outcome!=='PASS')status='FAILED';if(status==='APPROVED'&&d.kind==='SOP'&&documents.some(v=>v.kind===d.kind&&v.code===d.code&&v.revision>d.revision&&v.decisions.some(a=>a.decision==='QA_APPROVE')&&v.decisions.some(a=>a.decision==='PRODUCTION_APPROVE')))status='SUPERSEDED';return {...d,status};}),capas,investigations,recalls,history}));
 },{isolationLevel:'RepeatableRead'});}
 async trace(input:QmsTrace){return qmsTraceResultSchema.parse(await this.db.client.$transaction(tx=>this.traceIn(tx,input),{isolationLevel:'RepeatableRead'}));}
 private async traceIn(tx:Tx,input:QmsTrace){
  const batches=await tx.productionBatch.findMany({where:input.batchId?{id:input.batchId}:{rawStockMovement_batch:{some:{lotId:input.rawLotId,kind:'ISSUE'}}},include:{orderItem:{include:{product:true,order:{include:{customer:true}}}},rawStockMovement_batch:{where:{kind:'ISSUE'},include:{lot:true}},finishedGoodsLot_batch:{include:{preDeliveryTransfer_lot:{include:{preDeliveryReceipt_transfer:{include:{shipmentItem_receipt:{include:{shipment:true}}}}}}}}}});
  if(input.batchId&&!batches.length)throw new NotFoundException('Batch not found');
  return batches.map(b=>({batchId:b.id,batchReference:b.reference,status:b.status,product:b.orderItem.product.name,orderId:b.orderItem.orderId,customer:{id:b.orderItem.order.customerId,name:b.orderItem.order.customer.name},materials:b.rawStockMovement_batch.map(m=>({lotId:m.lotId,reference:m.lot.reference,quantity:m.quantityDelta.negated().toFixed()})),lots:b.finishedGoodsLot_batch.map(l=>({id:l.id,reference:l.reference,shipments:l.preDeliveryTransfer_lot.flatMap(t=>t.preDeliveryReceipt_transfer.flatMap(r=>r.shipmentItem_receipt.map(i=>({id:i.shipmentId,reference:i.shipment.reference,status:i.shipment.status,quantity:i.quantity.toFixed(),unitId:i.unitId,shipmentItemId:i.id}))))}))}));
 }
 async execute(actor:SessionUser,key:string,raw:QmsCommand){
  if(!actor.permissions.includes('qms.write'))throw new ForbiddenException('Quality management write permission required');
  const parsed=qmsCommandSchema.safeParse(raw);if(!parsed.success)throw new BadRequestException(parsed.error.issues.map(i=>i.message).join('; '));const c=parsed.data;
  const hash=createHash('sha256').update(JSON.stringify({actor:actor.id,c})).digest('hex');
  try{return await this.db.client.$transaction(async tx=>{
   await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('yascai-qms',0))::text`;
   const old=await tx.qualityCommand.findUnique({where:{key}});if(old){if(old.hash!==hash)throw new ConflictException('Request key has different content or actor');return old.result;}
   const result=await this.apply(tx,actor,key,c);
   await tx.auditEntry.create({data:{actorId:actor.id,entityType:'QualityManagement',entityId:result.id,action:'QMS_'+c.action.toUpperCase(),reason:c.reason,priorState:json(result.prior??null),currentState:json({command:c,result})}});
   await this.events.publishWorkflow(tx,{id:result.id,entityType:'QualityManagement',actorId:actor.id,key:'qms:'+key,requestHash:hash,action:c.action.startsWith('recall-')?'QMS_RECALL_CHANGED':c.action==='calibration'&&c.outcome==='FAIL'?'QMS_CALIBRATION_FAILED':'QMS_CHANGED',reason:c.reason,roles:['QA_MANAGER','PRODUCTION','QC_TECHNICIAN'],link:'/quality-management'});
   await tx.qualityCommand.create({data:{key,hash,result:json(result)}});return json(result);
  },{timeout:20000});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2003','P2034'].includes(e.code))throw new ConflictException('Duplicate quality reference or concurrent change');throw e;}
 }
 private async document(tx:Tx,actor:SessionUser,kind:string,code:string,body:unknown,releaseId?:string){const previous=await tx.qualityDocument.findFirst({where:{kind,code},orderBy:{revision:'desc'}});return tx.qualityDocument.create({data:{kind,code,revision:(previous?.revision??0)+1,body:json(body),createdById:actor.id,releaseId}});}
 private async activeSop(tx:Tx,id:string){const sop=await tx.qualityDocument.findUnique({where:{id},include:{decisions:true}});if(!sop||sop.kind!=='SOP'||!approvedDocument(sop))throw new ConflictException('Approved non-demo SOP required');const newer=await tx.qualityDocument.findMany({where:{kind:'SOP',code:sop.code,revision:{gt:sop.revision}},include:{decisions:true}});if(newer.some(d=>d.decisions.some(v=>v.decision==='QA_APPROVE')&&d.decisions.some(v=>v.decision==='PRODUCTION_APPROVE')))throw new ConflictException('SOP revision has been superseded');return sop;}
 private async apply(tx:Tx,actor:SessionUser,key:string,c:QmsCommand):Promise<{id:string;prior?:unknown;[key:string]:unknown}>{
  if(c.action==='sop'){
   if(!actor.roles.some(r=>r==='PRODUCTION'||r==='QA_MANAGER'))throw new ForbiddenException('QA or Production authors SOP revisions');
   return this.document(tx,actor,'SOP',c.code,{title:c.title,content:c.content,demoOnly:c.demoOnly});
  }
  if(c.action==='calibration'){
   if(!actor.roles.some(r=>r==='QC_TECHNICIAN'||r==='QA_MANAGER'))throw new ForbiddenException('QC or QA records calibration');
   if(c.validFrom>day())throw new BadRequestException('Calibration cannot be recorded before it occurs');
   return this.document(tx,actor,'CALIBRATION',c.instrumentReference,{instrumentReference:c.instrumentReference,certificateReference:c.certificateReference,validFrom:c.validFrom,validUntil:c.validUntil,outcome:c.outcome,evidence:c.evidence});
  }
  if(c.action==='review'){
   const d=await tx.qualityDocument.findUnique({where:{id:c.documentId},include:{decisions:true}});if(!d)throw new NotFoundException('Controlled document not found');
   if(d.decisions.some(v=>v.decision==='WITHDRAW'))throw new ConflictException('Withdrawn evidence cannot be reapproved');
   if(c.decision==='PRODUCTION_APPROVE'){if(d.kind!=='SOP'||!actor.roles.includes('PRODUCTION'))throw new ForbiddenException('Production approval is for SOPs only');}
   else {qaAuthority(actor);if(c.decision==='QA_APPROVE'&&d.createdById===actor.id)throw new ForbiddenException('Author cannot QA-approve own evidence');}
   if(c.decision!=='WITHDRAW'&&(d.body as {demoOnly?:boolean}).demoOnly)throw new ConflictException('DEMO/UNAPPROVED SOP cannot authorize live use');
   if(d.kind==='COA'&&c.decision!=='WITHDRAW')throw new ConflictException('Certificate was approved when issued');
   if(d.decisions.some(v=>v.decision===c.decision))throw new ConflictException('Decision is already recorded');
   await tx.qualityDecision.create({data:{documentId:d.id,decision:c.decision,actorId:actor.id,reason:c.reason}});return {id:d.id,prior:{decisions:d.decisions}};
  }
  if(c.action==='coa'){
   qaAuthority(actor);const sop=await this.activeSop(tx,c.sopId);
   const release=await tx.qARelease.findUnique({where:{id:c.releaseId},include:{batch:{include:{unit:true,orderItem:{include:{product:true,order:{include:{customer:true}}}}}},finalProduction:true,finalAttempt:{include:{qCReview_attempt:true,qCResult_attempt:{include:{check:{include:{unit:true}}}}}}}});
   if(!release||release.decision!=='APPROVE'||release.batch.status!=='RELEASED'||!release.finalAttempt||!release.finalProduction||release.finalAttempt.finalProductionId!==release.finalProductionId||release.finalAttempt.qCReview_attempt.length!==1||release.finalAttempt.qCReview_attempt[0]!.outcome!=='PASS'||!release.expiresOn||release.expiresOn.toISOString().slice(0,10)<=day())throw new ConflictException('Unexpired QA release and reviewed final results required');
   const attempt=release.finalAttempt;
   const checks=await tx.frozenQCCheck.findMany({where:{batchId:release.batchId,scope:'FINAL',stageId:null}});
   if(!checks.some(v=>v.mandatory)||checks.some(v=>v.mandatory&&!attempt.qCResult_attempt.some(r=>r.checkId===v.id&&r.outcome==='PASS')))throw new ConflictException('Mandatory final QC results must all pass');
   const calibrations=await tx.qualityDocument.findMany({where:{kind:'CALIBRATION',code:attempt.instrumentReference},include:{decisions:true},orderBy:{revision:'desc'}});
   const calibration=calibrations.filter(d=>(d.body as {validFrom:string}).validFrom<=attempt.observedAt.toLocaleDateString('en-CA',{timeZone:'Africa/Nairobi'})).sort((a,b)=>(b.body as {validFrom:string}).validFrom.localeCompare((a.body as {validFrom:string}).validFrom)||b.revision-a.revision)[0];
   if(!calibration||!calibrationCovers(calibration,attempt.observedAt))throw new ConflictException('Valid independently approved calibration at final sampling time required');
   if(await tx.recallBatch.count({where:{batchId:release.batchId,recall:{status:{in:['PENDING_APPROVAL','APPROVED','ACTIVE']}}}})||await tx.recallAffectedShipment.count({where:{recall:{status:{in:['PENDING_APPROVAL','APPROVED','ACTIVE']}},shipment:{shipmentItem_shipment:{some:{receipt:{transfer:{lot:{batchId:release.batchId}}}}}}}}))throw new ConflictException('Recalled batch cannot receive a certificate');
   const certificate=await this.document(tx,actor,'COA','COA-'+release.reference,{releaseId:release.id,releaseReference:release.reference,batchId:release.batchId,batchReference:release.batch.reference,product:release.batch.orderItem.product.name,customer:release.batch.orderItem.order.customer.name,orderReference:release.batch.orderItem.order.reference,lotReference:release.finalProduction.productLotReference,quantity:release.quantity.toFixed(),unit:release.batch.unit.code,manufacturedOn:release.createdAt.toLocaleDateString('en-CA',{timeZone:'Africa/Nairobi'}),expiresOn:release.expiresOn.toISOString().slice(0,10),specificationId:release.specificationId,specificationVersion:release.specificationVersion,sop:{id:sop.id,code:sop.code,revision:sop.revision},calibrationId:calibration.id,sampleIdentity:attempt.sampleIdentity,observedAt:attempt.observedAt,instrumentReference:attempt.instrumentReference,reviewerId:release.reviewerId,results:attempt.qCResult_attempt.map(r=>({code:r.check.code,method:r.check.methodReference,lower:r.check.lowerLimit?.toFixed()??null,upper:r.check.upperLimit?.toFixed()??null,expected:r.check.expectedValue,value:r.numericValue?.toFixed()??r.qualitativeValue,unit:r.check.unit?.code??null,outcome:r.outcome,evidence:r.evidence}))},release.id);
   await tx.qualityDecision.create({data:{documentId:certificate.id,decision:'QA_APPROVE',actorId:actor.id,reason:c.reason}});return certificate;
  }
  if(c.action==='investigate'){
   await tx.$queryRaw`SELECT id FROM "CustomerComplaint" WHERE id=${c.complaintId}::uuid FOR UPDATE`;
   const investigation=await tx.complaintInvestigation.findUnique({where:{complaintId_department:{complaintId:c.complaintId,department:c.department}}});
   if(!investigation||investigation.ownerId!==actor.id||!actor.roles.includes(c.department==='QA'?'QA_MANAGER':'PRODUCTION'))throw new ForbiddenException('Assigned department investigator required');
   if(investigation.status==='COMPLETE')throw new ConflictException('Completed investigation evidence is immutable');
   await tx.complaintInvestigation.update({where:{id:investigation.id},data:{status:'COMPLETE',findings:c.findings,rootCause:c.rootCause,completedAt:new Date()}});
   return {id:c.complaintId,prior:investigation};
  }
  if(c.action==='capa-plan'){
   qaAuthority(actor);await tx.$queryRaw`SELECT id FROM "CustomerComplaint" WHERE id=${c.complaintId}::uuid FOR UPDATE`;
   const complaint=await tx.customerComplaint.findUnique({where:{id:c.complaintId},include:{investigations:true}});if(!complaint||complaint.status==='CLOSED')throw new ConflictException('Open complaint required');requireCompleteInvestigations(complaint.investigations);
   const owner=await tx.user.findUnique({where:{id:c.ownerId},include:{roleAssignment_user:{where:{revokedAt:null}}}});if(!owner?.active||!owner.roleAssignment_user.some(v=>['QA_MANAGER','PRODUCTION','QC_TECHNICIAN'].includes(v.role)))throw new BadRequestException('Active QA, QC or Production CAPA owner required');
   if(new Date(c.dueAt)<=new Date())throw new BadRequestException('Future CAPA due date required');
   return tx.capaRecord.create({data:{reference:'CAPA-'+key,idempotencyKey:key,complaintId:c.complaintId,ownerId:c.ownerId,dueAt:new Date(c.dueAt),rootCause:c.rootCause,correctiveAction:c.correctiveAction,preventiveAction:c.preventiveAction,status:'OPEN'}});
  }
  if(c.action==='capa-implement'||c.action==='capa-verify'){
   await tx.$queryRaw`SELECT id FROM "CapaRecord" WHERE id=${c.capaId}::uuid FOR UPDATE`;
   const capa=await tx.capaRecord.findUniqueOrThrow({where:{id:c.capaId}});
   if(c.action==='capa-implement'){if(capa.ownerId!==actor.id)throw new ForbiddenException('Assigned CAPA owner required');if(capa.status!=='OPEN'||!capa.rootCause||!capa.correctiveAction||!capa.preventiveAction)throw new ConflictException('Complete open CAPA plan required');await tx.capaRecord.update({where:{id:capa.id},data:{status:'EFFECTIVENESS_CHECK'}});}
   else {qaAuthority(actor);if(capa.ownerId===actor.id)throw new ForbiddenException('Independent effectiveness verifier required');if(capa.status!=='EFFECTIVENESS_CHECK')throw new ConflictException('Implementation evidence required before verification');await tx.capaRecord.update({where:{id:capa.id},data:{status:c.effective?'CLOSED':'OPEN',effectivenessEvidence:c.evidence,closedAt:c.effective?new Date():null}});}
   return {id:capa.id,prior:capa};
  }
  if(c.action==='complaint-disposition'){
   qaAuthority(actor);await tx.$queryRaw`SELECT id FROM "CustomerComplaint" WHERE id=${c.complaintId}::uuid FOR UPDATE`;
   const complaint=await tx.customerComplaint.findUniqueOrThrow({where:{id:c.complaintId},include:{investigations:true}});requireCompleteInvestigations(complaint.investigations);
   if(complaint.status==='CLOSED')throw new ConflictException('Closed complaint cannot change disposition');
   await tx.customerComplaint.update({where:{id:complaint.id},data:{status:c.disposition==='RECALL'?'CONTAINMENT_OR_RECALL':'RESOLUTION_IN_PROGRESS',disposition:c.disposition,dispositionReason:c.reason,dispositionAt:new Date(),version:{increment:1}}});return {id:complaint.id,prior:{status:complaint.status,disposition:complaint.disposition}};
  }
  if(c.action==='complaint-close'){
   qaAuthority(actor);await tx.$queryRaw`SELECT id FROM "CustomerComplaint" WHERE id=${c.complaintId}::uuid FOR UPDATE`;
   const complaint=await tx.customerComplaint.findUniqueOrThrow({where:{id:c.complaintId},include:{investigations:true,capas:true,recalls:true,returns:true}});requireCompleteInvestigations(complaint.investigations);
   if(complaint.disposition==='RECALL'&&!complaint.recalls.length||complaint.disposition==='RETURN'&&!complaint.returns.length)throw new ConflictException('Required recall or return resolution record is missing');
   if(complaint.status==='CLOSED'||!complaint.disposition||complaint.capas.some(v=>v.status!=='CLOSED')||complaint.recalls.some(v=>v.status!=='CLOSED')||complaint.returns.some(v=>!['CLOSED','DISPOSED','REWORKED','RESTOCKED'].includes(v.status)))throw new ConflictException('Disposition and all CAPA, recall and return obligations must be resolved');
   await tx.customerComplaint.update({where:{id:complaint.id},data:{status:'CLOSED',closureReason:c.customerResponse,closedAt:new Date(),version:{increment:1}}});return {id:complaint.id,prior:{status:complaint.status}};
  }
  if(c.action==='recall-start'){
   qaAuthority(actor);await tx.$queryRaw`SELECT id FROM "ProductionBatch" WHERE id=${c.batchId}::uuid FOR UPDATE`;
   const lots=await tx.finishedGoodsLot.findMany({where:{batchId:c.batchId},orderBy:{id:'asc'}});for(const lot of lots)await tx.$queryRaw`SELECT id FROM "FinishedGoodsLot" WHERE id=${lot.id}::uuid FOR UPDATE`;
   const trace=await this.traceIn(tx,{batchId:c.batchId});const batch=trace[0]!;
   if(c.complaintId){await tx.$queryRaw`SELECT id FROM "CustomerComplaint" WHERE id=${c.complaintId}::uuid FOR UPDATE`;const complaint=await tx.customerComplaint.findUniqueOrThrow({where:{id:c.complaintId}});if(complaint.status==='CLOSED'||complaint.customerId!==batch.customer.id||complaint.batchId&&complaint.batchId!==c.batchId)throw new ConflictException('Open complaint and affected customer/batch must match');}
   if(await tx.recallBatch.count({where:{batchId:c.batchId,recall:{status:{in:['PENDING_APPROVAL','APPROVED','ACTIVE']}}}}))throw new ConflictException('Batch already under active recall containment');
   const scope=trace.flatMap(b=>b.lots.flatMap(l=>l.shipments));
   const recall=await tx.recallCase.create({data:{reference:'REC-'+key,idempotencyKey:key,complaintId:c.complaintId,status:'PENDING_APPROVAL',severity:c.severity,reason:c.reason,scopeJson:json(scope),scopeSnapshot:json(trace),scopeVersion:1,containedBatches:{create:{batchId:c.batchId}}}});
   if(c.complaintId)await tx.customerComplaint.update({where:{id:c.complaintId},data:{status:'CONTAINMENT_OR_RECALL',version:{increment:1}}});
   const totals=new Map<string,Prisma.Decimal>();for(const line of scope)if(line.status==='CONFIRMED')totals.set(line.id,(totals.get(line.id)??new Prisma.Decimal(0)).plus(line.quantity));
   if(totals.size)await tx.recallAffectedShipment.createMany({data:[...totals].map(([shipmentId,deliveredQuantity])=>({recallId:recall.id,shipmentId,deliveredQuantity}))});
   return {id:recall.id,reference:recall.reference,batchReference:batch.batchReference};
  }
  if(c.action==='recall-approve'||c.action==='recall-recover'||c.action==='recall-close'){
   qaAuthority(actor);await tx.$queryRaw`SELECT id FROM "RecallCase" WHERE id=${c.recallId}::uuid FOR UPDATE`;
   const recall=await tx.recallCase.findUniqueOrThrow({where:{id:c.recallId},include:{affected:true}});
   if(c.action==='recall-approve'){
    if(recall.status!=='PENDING_APPROVAL')throw new ConflictException('Pending recall required');
    await tx.recallCase.update({where:{id:recall.id},data:{status:'APPROVED',approvedById:actor.id,approvedAt:new Date()}});
   }else{
    if(!['APPROVED','ACTIVE'].includes(recall.status))throw new ConflictException('Approved active recall required');
    if(c.action==='recall-recover'){
     const line=recall.affected.find(v=>v.shipmentId===c.shipmentId);if(!line)throw new ConflictException('Shipment outside frozen recall scope');
     const recovered=line.recoveredQuantity.plus(c.recoveredQuantity),disposed=line.dispositionQuantity.plus(c.dispositionQuantity);
     if(recovered.plus(disposed).gt(line.deliveredQuantity))throw new ConflictException('Recovery and disposition exceed recalled delivered quantity');
     if(recovered.plus(disposed).lt(line.deliveredQuantity)&&!c.unrecoveredReason)throw new ConflictException('Unrecovered quantity requires a reason');
     await tx.recallAffectedShipment.update({where:{id:line.id},data:{recoveredQuantity:recovered,dispositionQuantity:disposed,unrecoveredReason:c.unrecoveredReason}});
     await tx.recallCase.update({where:{id:recall.id},data:{status:'ACTIVE'}});
    }else{
     if(recall.affected.some(v=>v.recoveredQuantity.plus(v.dispositionQuantity).lt(v.deliveredQuantity)&&!v.unrecoveredReason))throw new ConflictException('Reconcile every affected shipment before closure');
     await tx.recallCase.update({where:{id:recall.id},data:{status:'CLOSED',closedAt:new Date(),closureReason:c.reason}});
    }
   }
   return {id:recall.id,prior:recall};
  }
  throw new BadRequestException('Unsupported quality action');
 }
}
