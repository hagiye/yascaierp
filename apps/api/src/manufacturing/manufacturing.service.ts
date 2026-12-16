import { BadRequestException,ConflictException,ForbiddenException,Inject,Injectable,NotFoundException } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { batchListSchema,batchViewSchema,type BatchAction,type StageCompletion,type SessionUser,type Role,type TenantScope } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { orderRequest,type OrderTx } from '../orders/transaction.js';
import { OrderNotifications } from '../orders/notifications.js';
import { assertProductionEligible } from '../catalog/eligibility.js';
import { checkView } from '../procurement/common.js';
import { materialState,priorStagesPassed,unresolved,json } from './gates.js';
@Injectable()
export class ManufacturingService {
 constructor(@Inject(DatabaseService) private readonly db:DatabaseService,@Inject(OrderNotifications) private readonly events:OrderNotifications){}
 async evidence(tx:OrderTx,id:string,actor:SessionUser,input:BatchAction,hash:string,action:string,prior:object,current:object,roles:Role[]=['PRODUCTION','QC_TECHNICIAN']){
  await tx.auditEntry.create({data:{actorId:actor.id,entityType:'ProductionBatch',entityId:id,action,reason:input.reason,priorState:json(prior),currentState:json(current)}});
  await this.events.publishWorkflow(tx,{id,entityType:'ProductionBatch',actorId:actor.id,key:input.idempotencyKey,requestHash:hash,action,reason:input.reason,roles,link:'/manufacturing/batches/'+id});
 }
 async lock(tx:OrderTx,id:string,scope:TenantScope){await tx.$queryRaw`SELECT id FROM "ProductionBatch" WHERE id=${id}::uuid AND "companyId"=${scope.companyId}::uuid AND "branchId"=${scope.branchId!}::uuid AND "departmentId"=${scope.departmentId!}::uuid FOR UPDATE`;const b=await tx.productionBatch.findFirst({where:{id,companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{orderItem:{include:{order:true,product:true}},materialAllocation:true}});if(!b?.materialAllocation)throw new NotFoundException('Allocated batch not found');return b;}
 async list(scope:TenantScope){const rows=await this.db.client.productionBatch.findMany({where:{materialAllocation:{isNot:null},companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!},include:{orderItem:{include:{order:true,product:true}}},orderBy:{createdAt:'desc'}});return batchListSchema.parse(rows.map(b=>({id:b.id,reference:b.reference,status:b.status,orderReference:b.orderItem.order.reference,product:b.orderItem.product.name,initialized:!!b.initializedAt})));}
 async initialize(id:string,input:BatchAction,actor:SessionUser,scope:TenantScope){
  await orderRequest(this.db.client,input.idempotencyKey,actor,'BATCH_INITIALIZED',{id,...input},async(tx,hash)=>{
   const allocation=await tx.materialRequest.findUnique({where:{batchId:id}});if(!allocation)throw new NotFoundException('Material allocation required');
   await tx.$queryRaw`SELECT id FROM "MaterialRequest" WHERE id=${allocation.id}::uuid FOR UPDATE`;
   const b=await this.lock(tx,id,scope);if(!['ACCEPTED','IN_PRODUCTION','PARTIALLY_SHIPPED'].includes(b.orderItem.order.status)||b.initializedAt||b.status!=='PLANNED'||await tx.batchStage.count({where:{batchId:id}}))throw new ConflictException('Batch execution already initialized');
   if(!await materialState(tx,id).then(s=>s.ready))throw new ConflictException('All frozen material demand must be issued from reviewed incoming-QC-passed lots');
   const snapshot=b.templateSnapshot as {finalSpecification?:{id?:string}};const finalId=snapshot.finalSpecification?.id;
   if(!finalId)throw new ConflictException('Frozen final specification is missing');
   await assertProductionEligible(tx,{productId:b.orderItem.productId,bomId:b.bomId,templateId:b.templateId,finalSpecificationId:finalId});
   const template=await tx.productionTemplateVersion.findUniqueOrThrow({where:{id:b.templateId},include:{stageDefinition_template:{include:{qcSpecification:{include:{qCCheckDefinition_specification:true}}},orderBy:{sequence:'asc'}}}});
   const final=await tx.qCSpecification.findUniqueOrThrow({where:{id:finalId},include:{qCCheckDefinition_specification:true}});
   if(!isDeepStrictEqual(b.templateSnapshot,json({template,finalSpecification:final})))throw new ConflictException('Frozen template/specification snapshot differs from its approved source');
   const freeze=async(scope:'STAGE'|'FINAL',stageId:string|null,spec:typeof final)=>{for(const c of spec.qCCheckDefinition_specification)await tx.frozenQCCheck.create({data:{scope,batchId:id,stageId,sourceCheckId:c.id,specificationVersion:spec.version,code:c.code,methodReference:c.methodReference,kind:c.kind,mandatory:c.mandatory,lowerLimit:c.lowerLimit,upperLimit:c.upperLimit,expectedValue:c.expectedValue,sampleRule:c.sampleRule,requiredRole:c.requiredRole,unitId:c.unitId}});};
   for(const source of template.stageDefinition_template){const stage=await tx.batchStage.create({data:{batchId:id,sourceStageId:source.id,sequence:source.sequence,name:source.name,instructions:source.instructions,mandatoryQC:source.mandatoryQC,requiredRole:source.requiredRole}});if(source.qcSpecification)await freeze('STAGE',stage.id,source.qcSpecification);}
   await freeze('FINAL',null,final);
   await tx.productionBatch.update({where:{id},data:{initializedAt:new Date(),status:'IN_PROGRESS',version:{increment:1}}});
   await this.evidence(tx,id,actor,input,hash,'BATCH_INITIALIZED',{status:b.status},{status:'IN_PROGRESS',templateId:template.id,templateVersion:template.version,finalSpecificationId:finalId});return id;
  });return this.detail(id,undefined,scope);
 }
 async start(id:string,stageId:string,input:BatchAction,actor:SessionUser,scope:TenantScope){
  await orderRequest(this.db.client,input.idempotencyKey,actor,'STAGE_STARTED',{id,stageId,...input},async(tx,hash)=>{
   const b=await this.lock(tx,id,scope);const s=await tx.batchStage.findFirst({where:{id:stageId,batchId:id}});
   if(!b.initializedAt||b.status!=='IN_PROGRESS'||!s||s.status!=='WAITING'||!await priorStagesPassed(tx,id,s.sequence)||(await unresolved(tx,id)).length)throw new ConflictException('Start blocked: prior stages require an authorized pass and batch must have no open hold');
   if(!actor.roles.includes(s.requiredRole))throw new ForbiddenException('The frozen stage operator role is required');
   await tx.batchStage.update({where:{id:stageId},data:{status:'IN_PROGRESS',startedAt:new Date(),version:{increment:1}}});await tx.productionBatch.update({where:{id},data:{version:{increment:1}}});
   await this.evidence(tx,id,actor,input,hash,'STAGE_STARTED',{stageId,status:s.status},{stageId,status:'IN_PROGRESS'});return id;
  });return this.detail(id,undefined,scope);
 }
 async complete(id:string,stageId:string,input:StageCompletion,actor:SessionUser,scope:TenantScope){
  await orderRequest(this.db.client,input.idempotencyKey,actor,'STAGE_SUBMITTED',{id,stageId,...input},async(tx,hash)=>{
   const b=await this.lock(tx,id,scope);const s=await tx.batchStage.findFirst({where:{id:stageId,batchId:id},include:{frozenQCCheck_stage:true}});
   if(b.status!=='IN_PROGRESS'||!s||s.status!=='IN_PROGRESS'||!s.startedAt||!await priorStagesPassed(tx,id,s.sequence)||(await unresolved(tx,id)).length)throw new ConflictException('Only the current running stage can be submitted');
   if(!actor.roles.includes(s.requiredRole))throw new ForbiddenException('The frozen stage operator role is required');
   const completedAt=new Date(input.completedAt);if(completedAt<s.startedAt||completedAt>new Date())throw new BadRequestException('Completion time must be between stage start and now');
   await tx.stageExecution.create({data:{stageId,actorId:actor.id,idempotencyKey:input.idempotencyKey,operator:input.operator,quantity:input.quantity,measurements:json(input.measurements),deviations:input.deviations,reason:input.reason,completedAt}});
   const status=s.mandatoryQC||s.frozenQCCheck_stage.some(c=>c.mandatory)?'AWAITING_QC':'PASSED';
   await tx.batchStage.update({where:{id:stageId},data:{status,completedAt,version:{increment:1}}});await tx.productionBatch.update({where:{id},data:{version:{increment:1}}});
   await this.evidence(tx,id,actor,input,hash,'STAGE_SUBMITTED',{stageId,status:s.status},{stageId,status,quantity:input.quantity,deviations:input.deviations});return id;
  });return this.detail(id,undefined,scope);
 }
 async detail(id:string,transaction?:OrderTx,scope?:TenantScope){const read=async(tx:OrderTx)=>{
  const scopeWhere=scope?{companyId:scope.companyId,branchId:scope.branchId!,departmentId:scope.departmentId!}:{};
  const b=await tx.productionBatch.findFirst({where:{id,...scopeWhere},include:{orderItem:{include:{order:true,product:true}},unit:true,batchStage_batch:{include:{frozenQCCheck_stage:true,executions:{include:{actor:true},orderBy:{createdAt:'asc'}}},orderBy:{sequence:'asc'}}}});if(!b)throw new NotFoundException('Batch not found');
  const m=await materialState(tx,id);const held=(await unresolved(tx,id)).length>0;const stages=[];
  for(const s of b.batchStage_batch){const lockReason=b.status!=='IN_PROGRESS'?'Batch is '+b.status:held?'A blocking nonconformity is unresolved':!await priorStagesPassed(tx,id,s.sequence)?'Previous stages require complete authorized QC passes':s.status!=='WAITING'?'Stage is '+s.status:null;
   stages.push({id:s.id,sequence:s.sequence,name:s.name,instructions:s.instructions,mandatoryQC:s.mandatoryQC,requiredRole:s.requiredRole,status:s.status,startedAt:s.startedAt?.toISOString()??null,completedAt:s.completedAt?.toISOString()??null,startAllowed:lockReason===null,lockReason,checks:s.frozenQCCheck_stage.map(c=>({...checkView(c),sourceCheckId:c.sourceCheckId,specificationVersion:c.specificationVersion})),executions:s.executions.map(e=>({id:e.id,actor:e.actor.displayName,operator:e.operator,quantity:e.quantity.toFixed(),completedAt:e.completedAt.toISOString(),measurements:e.measurements,deviations:e.deviations,reason:e.reason,kind:e.kind}))});
  }
  const snapshot=b.templateSnapshot as {template?:{version?:number};finalSpecification?:{id?:string}};
  return batchViewSchema.parse({id:b.id,reference:b.reference,status:b.status,version:b.version,initializedAt:b.initializedAt?.toISOString()??null,orderId:b.orderItem.orderId,orderReference:b.orderItem.order.reference,product:b.orderItem.product.name,unit:b.unit.code,plannedQuantity:b.plannedQuantity.toFixed(),finishedQuantity:b.finishedQuantity?.toFixed()??null,bomId:b.bomId,templateId:b.templateId,templateVersion:snapshot.template?.version??null,finalSpecificationId:snapshot.finalSpecification?.id??null,bomSnapshot:b.bomSnapshot,templateSnapshot:b.templateSnapshot,materialRequestId:m.requestId,materialReady:m.ready,blockingReason:!m.ready?'All required materials must be issued with reviewed incoming QC':held?'Blocking nonconformity requires QA disposition/resolution':['ON_HOLD','REJECTED'].includes(b.status)?'Batch is '+b.status:null,materials:m.materials,stages});
 };return transaction?read(transaction):this.db.client.$transaction(read,{isolationLevel:'RepeatableRead',timeout:15000});}
}
