import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ZodError } from 'zod';
import { createHash } from 'node:crypto';
import { bomInputSchema, qcInputSchema, templateInputSchema, productDetailSchema, productSchema, catalogOptionsSchema, type DefinitionKind, type BomInput, type QCInput, type TemplateInput, type SessionUser } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { Prisma, type ApprovalStatus } from '../generated/prisma/client.js';
import { validateBom, validateChecks, validateStages } from './validation.js';

type Tx=Prisma.TransactionClient;
const names={BOM:'BomRevision',TEMPLATE:'ProductionTemplateVersion',QC:'QCSpecification'};
const named=(v:{id:string;code:string;name:string})=>({id:v.id,code:v.code,name:v.name});
const reviewsInclude={include:{actor:{select:{id:true,displayName:true}}},orderBy:{createdAt:'asc' as const}};
async function load(tx:Tx,kind:DefinitionKind,id:string){
 const row=kind==='BOM'?await tx.bomRevision.findUnique({where:{id}}):kind==='TEMPLATE'?await tx.productionTemplateVersion.findUnique({where:{id}}):await tx.qCSpecification.findUnique({where:{id}});
 if(!row)throw new NotFoundException('Definition not found');return row;
}
async function update(tx:Tx,kind:DefinitionKind,id:string,data:{status:ApprovalStatus;qaApprovedById?:string;productionApprovedById?:string;approvedAt?:Date}){
 if(kind==='BOM')return tx.bomRevision.update({where:{id},data});if(kind==='TEMPLATE')return tx.productionTemplateVersion.update({where:{id},data});return tx.qCSpecification.update({where:{id},data});
}
@Injectable()
export class CatalogService {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){}
 async options(){const [units,materials]=await Promise.all([this.database.client.unit.findMany({orderBy:{code:'asc'}}),this.database.client.rawMaterial.findMany({where:{active:true},orderBy:{code:'asc'}})]);return catalogOptionsSchema.parse({units:units.map(named),materials:materials.map(v=>({...named(v),unitId:v.unitId}))});}
 async list(){const rows=await this.database.client.product.findMany({include:{unit:true},orderBy:{code:'asc'},take:500});return rows.map(p=>productSchema.parse({...named(p),category:p.category,active:p.active,unit:named(p.unit)}));}
 async detail(id:string){
 const p=await this.database.client.product.findUnique({where:{id},include:{unit:true,bomRevision_product:{include:{unit:true,bomLine_bom:{include:{material:true,unit:true},orderBy:{lineNumber:'asc'}},reviews:reviewsInclude},orderBy:{revision:'desc'}},qCSpecification_product:{include:{qCCheckDefinition_specification:{include:{unit:true},orderBy:{code:'asc'}},reviews:reviewsInclude},orderBy:[{code:'asc'},{version:'desc'}]},productionTemplateVersion_product:{include:{stageDefinition_template:{orderBy:{sequence:'asc'}},reviews:reviewsInclude},orderBy:{version:'desc'}}}});
 if(!p)throw new NotFoundException('Product not found');
 const common=(d:{id:string;status:ApprovalStatus;demoOnly:boolean;createdAt:Date;approvedAt:Date|null;qaApprovedById:string|null;productionApprovedById:string|null;reviews:{id:string;createdAt:Date;reviewerRole:string;decision:string;reason:string;evidenceReference:string;actor:{id:string;displayName:string}}[]},number:number)=>({id:d.id,number,status:d.status,demoOnly:d.demoOnly,createdAt:d.createdAt.toISOString(),approvedAt:d.approvedAt?.toISOString()??null,qaApprovedById:d.qaApprovedById,productionApprovedById:d.productionApprovedById,reviews:d.reviews.map(r=>({id:r.id,createdAt:r.createdAt.toISOString(),reviewerRole:r.reviewerRole,decision:r.decision,reason:r.reason,evidenceReference:r.evidenceReference,actor:r.actor}))});
 return productDetailSchema.parse({...named(p),category:p.category,active:p.active,unit:named(p.unit),boms:p.bomRevision_product.map(b=>({...common(b,b.revision),baseQuantity:b.baseQuantity.toFixed(),yieldFactor:b.yieldFactor.toFixed(),unit:named(b.unit),lines:b.bomLine_bom.map(l=>({id:l.id,lineNumber:l.lineNumber,quantity:l.quantity.toFixed(),material:named(l.material),unit:named(l.unit)}))})),specifications:p.qCSpecification_product.map(q=>({...common(q,q.version),code:q.code,scope:q.scope,checks:q.qCCheckDefinition_specification.map(c=>({id:c.id,code:c.code,methodReference:c.methodReference,kind:c.kind,mandatory:c.mandatory,lowerLimit:c.lowerLimit?.toFixed()??null,upperLimit:c.upperLimit?.toFixed()??null,expectedValue:c.expectedValue,sampleRule:c.sampleRule,requiredRole:c.requiredRole,unitId:c.unitId,unit:c.unit?named(c.unit):null}))})),templates:p.productionTemplateVersion_product.map(t=>({...common(t,t.version),name:t.name,stages:t.stageDefinition_template.map(s=>({id:s.id,sequence:s.sequence,name:s.name,instructions:s.instructions,mandatoryQC:s.mandatoryQC,requiredRole:s.requiredRole,qcSpecificationId:s.qcSpecificationId}))}))});
 }
 private async mutate(productId:string,key:string,actor:SessionUser,operation:string,input:unknown,run:(tx:Tx)=>Promise<{id:string;kind:string;prior?:string;status?:string}>){
 const hash=createHash('sha256').update(JSON.stringify({productId,actorId:actor.id,operation,input})).digest('hex');
 try {return await this.database.client.$transaction(async tx=>{
  const product=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Product" WHERE id=${productId}::uuid FOR UPDATE`;
  if(!product.length)throw new NotFoundException('Product not found');
  const existing=await tx.outboxEvent.findUnique({where:{deduplicationKey:'catalog:'+key}});
  if(existing){const payload=existing.payload as {requestHash?:string};if(payload.requestHash!==hash)throw new ConflictException('Idempotency key already used for a different request');return existing.entityId;}
  const result=await run(tx);
  await tx.auditEntry.create({data:{actorId:actor.id,action:operation,entityType:result.kind,entityId:result.id,priorState:{status:result.prior??null},currentState:{status:result.status??'DRAFT'},reason:typeof input==='object' && input!==null && 'reason' in input?String(input.reason):'Definition created as a new draft'}});
  await tx.outboxEvent.create({data:{actorId:actor.id,eventType:operation,entityType:result.kind,entityId:result.id,payload:{productId,requestHash:hash,status:result.status??'DRAFT'},deduplicationKey:'catalog:'+key}});
  return result.id;
 },{timeout:15000});}catch(e){if(e instanceof ZodError)throw new BadRequestException('Definition is incomplete or invalid: '+e.issues.map(i=>i.message).join('; '));if(e instanceof Prisma.PrismaClientKnownRequestError && ['P2002','P2003','P2034'].includes(e.code))throw new ConflictException('Conflicting reference or concurrent request; use valid references and retry with the same request key');throw e;}
 }
 async createProduct(input:{idempotencyKey:string;code:string;name:string;category:'LABELING_CASEIN'|'CORRUGATION_PASTING'|'SIZING'|'LAMINATION'|'WOOD'|'PET';unitId:string},actor:SessionUser){
 const hash=createHash('sha256').update(JSON.stringify({actorId:actor.id,input})).digest('hex');
 try {const result=await this.database.client.$transaction(async tx=>{
  const old=await tx.outboxEvent.findUnique({where:{deduplicationKey:'catalog:'+input.idempotencyKey}});if(old){if((old.payload as {requestHash?:string}).requestHash!==hash)throw new ConflictException('Idempotency key already used');return old.entityId;}
  if(!await tx.unit.findUnique({where:{id:input.unitId}}))throw new BadRequestException('Unit not found');
  const {idempotencyKey,...data}=input;const p=await tx.product.create({data});await tx.auditEntry.create({data:{actorId:actor.id,action:'PRODUCT_CREATED',entityType:'Product',entityId:p.id,currentState:data,reason:'Product master created'}});await tx.outboxEvent.create({data:{actorId:actor.id,eventType:'PRODUCT_CREATED',entityType:'Product',entityId:p.id,payload:{requestHash:hash},deduplicationKey:'catalog:'+idempotencyKey}});return p.id;
 });return this.detail(result);}catch(e){if(e instanceof ZodError)throw new BadRequestException('Definition is incomplete or invalid: '+e.issues.map(i=>i.message).join('; '));if(e instanceof Prisma.PrismaClientKnownRequestError && ['P2002','P2003'].includes(e.code))throw new ConflictException('Product code, request key or unit conflicts with existing records');throw e;}
 }
 async createBom(productId:string,input:BomInput,actor:SessionUser){await this.mutate(productId,input.idempotencyKey,actor,'BOM_DRAFT_CREATED',input,async tx=>({id:await this.insertBom(tx,productId,input,actor.id),kind:'BomRevision'}));return this.detail(productId);}
 private async insertBom(tx:Tx,productId:string,input:BomInput,actorId:string){
 await validateBom(tx,productId,input);const latest=await tx.bomRevision.aggregate({where:{productId},_max:{revision:true}});
 const b=await tx.bomRevision.create({data:{productId,createdById:actorId,revision:(latest._max.revision??0)+1,demoOnly:input.demoOnly,unitId:input.unitId,baseQuantity:input.baseQuantity,yieldFactor:input.yieldFactor,bomLine_bom:{create:input.lines.map((l,i)=>({...l,lineNumber:i+1}))}}});return b.id;
 }
 async createQC(productId:string,input:QCInput,actor:SessionUser){await this.mutate(productId,input.idempotencyKey,actor,'QC_DRAFT_CREATED',input,async tx=>({id:await this.insertQC(tx,productId,input,actor.id),kind:'QCSpecification'}));return this.detail(productId);}
 private async insertQC(tx:Tx,productId:string,input:QCInput,actorId:string){validateChecks(input);for(const c of input.checks)if(c.unitId && !await tx.unit.findUnique({where:{id:c.unitId}}))throw new BadRequestException('Measurement unit not found');const latest=await tx.qCSpecification.aggregate({where:{productId,scope:input.scope,code:input.code},_max:{version:true}});const q=await tx.qCSpecification.create({data:{productId,createdById:actorId,code:input.code,scope:input.scope,version:(latest._max.version??0)+1,demoOnly:input.demoOnly,qCCheckDefinition_specification:{create:input.checks}}});return q.id;}
 async createTemplate(productId:string,input:TemplateInput,actor:SessionUser){await this.mutate(productId,input.idempotencyKey,actor,'TEMPLATE_DRAFT_CREATED',input,async tx=>({id:await this.insertTemplate(tx,productId,input,actor.id),kind:'ProductionTemplateVersion'}));return this.detail(productId);}
 private async insertTemplate(tx:Tx,productId:string,input:TemplateInput,actorId:string){await validateStages(tx,productId,input);const latest=await tx.productionTemplateVersion.aggregate({where:{productId},_max:{version:true}});const t=await tx.productionTemplateVersion.create({data:{productId,createdById:actorId,version:(latest._max.version??0)+1,name:input.name,demoOnly:input.demoOnly,stageDefinition_template:{create:input.stages.map((s,i)=>({...s,sequence:i+1}))}}});return t.id;}
 async clone(productId:string,kind:DefinitionKind,id:string,input:{idempotencyKey:string;reason:string},actor:SessionUser){
 await this.mutate(productId,input.idempotencyKey,actor,'DEFINITION_CLONED',{kind,id,...input},async tx=>{
  const d=await load(tx,kind,id);if(d.productId!==productId)throw new NotFoundException('Definition not found for this product');
  let created:string;
  if(kind==='BOM'){const b=await tx.bomRevision.findUniqueOrThrow({where:{id},include:{bomLine_bom:true}});created=await this.insertBom(tx,productId,bomInputSchema.parse({idempotencyKey:input.idempotencyKey,demoOnly:b.demoOnly,unitId:b.unitId,baseQuantity:b.baseQuantity.toFixed(),yieldFactor:b.yieldFactor.toFixed(),lines:b.bomLine_bom.map(l=>({materialId:l.materialId,unitId:l.unitId,quantity:l.quantity.toFixed()}))}),actor.id);}
  else if(kind==='QC'){const q=await tx.qCSpecification.findUniqueOrThrow({where:{id},include:{qCCheckDefinition_specification:true}});created=await this.insertQC(tx,productId,qcInputSchema.parse({idempotencyKey:input.idempotencyKey,code:q.code,scope:q.scope,demoOnly:q.demoOnly,checks:q.qCCheckDefinition_specification.map(c=>({code:c.code,methodReference:c.methodReference,kind:c.kind,mandatory:c.mandatory,lowerLimit:c.lowerLimit?.toFixed()??null,upperLimit:c.upperLimit?.toFixed()??null,expectedValue:c.expectedValue,sampleRule:c.sampleRule,requiredRole:c.requiredRole,unitId:c.unitId}))}),actor.id);}
  else{const t=await tx.productionTemplateVersion.findUniqueOrThrow({where:{id},include:{stageDefinition_template:{orderBy:{sequence:'asc'}}}});created=await this.insertTemplate(tx,productId,templateInputSchema.parse({idempotencyKey:input.idempotencyKey,name:t.name,demoOnly:t.demoOnly,stages:t.stageDefinition_template.map(s=>({name:s.name,instructions:s.instructions,mandatoryQC:s.mandatoryQC,requiredRole:s.requiredRole,qcSpecificationId:s.qcSpecificationId}))}),actor.id);}
  return {id:created,kind:names[kind]};
 });return this.detail(productId);
 }
 private async validateForReview(tx:Tx,productId:string,kind:DefinitionKind,id:string){
 const p=await tx.product.findUniqueOrThrow({where:{id:productId}});if(!p.active)throw new ConflictException('Inactive products cannot be approved');
 if(kind==='BOM'){const b=await tx.bomRevision.findUniqueOrThrow({where:{id},include:{bomLine_bom:true}});await validateBom(tx,productId,bomInputSchema.parse({idempotencyKey:id,demoOnly:b.demoOnly,unitId:b.unitId,baseQuantity:b.baseQuantity.toFixed(),yieldFactor:b.yieldFactor.toFixed(),lines:b.bomLine_bom.map(l=>({materialId:l.materialId,unitId:l.unitId,quantity:l.quantity.toFixed()}))}));}
 else if(kind==='TEMPLATE'){const t=await tx.productionTemplateVersion.findUniqueOrThrow({where:{id},include:{stageDefinition_template:{orderBy:{sequence:'asc'}}}});await validateStages(tx,productId,templateInputSchema.parse({idempotencyKey:id,name:t.name,demoOnly:t.demoOnly,stages:t.stageDefinition_template.map(s=>({name:s.name,instructions:s.instructions,mandatoryQC:s.mandatoryQC,requiredRole:s.requiredRole,qcSpecificationId:s.qcSpecificationId}))}),true);}
 else{const q=await tx.qCSpecification.findUniqueOrThrow({where:{id},include:{qCCheckDefinition_specification:true}});validateChecks(qcInputSchema.parse({idempotencyKey:id,code:q.code,scope:q.scope,demoOnly:q.demoOnly,checks:q.qCCheckDefinition_specification.map(c=>({code:c.code,methodReference:c.methodReference,kind:c.kind,mandatory:c.mandatory,lowerLimit:c.lowerLimit?.toFixed()??null,upperLimit:c.upperLimit?.toFixed()??null,expectedValue:c.expectedValue,sampleRule:c.sampleRule,requiredRole:c.requiredRole,unitId:c.unitId}))}));}
 }
 async transition(productId:string,kind:DefinitionKind,id:string,action:'submit'|'approve-production'|'approve-qa'|'reject',input:{idempotencyKey:string;reason:string;evidenceReference?:string},actor:SessionUser){
 await this.mutate(productId,input.idempotencyKey,actor,'DEFINITION_'+action.toUpperCase(),{kind,id,...input},async tx=>{
  const d=await load(tx,kind,id);if(d.productId!==productId)throw new NotFoundException('Definition not found for this product');
  if(d.demoOnly)throw new ConflictException('DEMO/UNAPPROVED definitions cannot enter live approval. Create a separate real definition using signed-off source data.');
  if(action==='submit'){if(d.status!=='DRAFT')throw new ConflictException('Only drafts can be submitted');await this.validateForReview(tx,productId,kind,id);await update(tx,kind,id,{status:'IN_REVIEW'});return {id,kind:names[kind],prior:d.status,status:'IN_REVIEW'};}
  if(d.status!=='IN_REVIEW')throw new ConflictException('Definition must be awaiting review');
  const reviewerRole=action==='approve-production'?'PRODUCTION':action==='approve-qa'?'QA_MANAGER':actor.roles.includes('QA_MANAGER')?'QA_MANAGER':'PRODUCTION';
  if(!actor.roles.includes(reviewerRole))throw new ForbiddenException('Only an authorized QA or Production reviewer may act');
  if((reviewerRole==='PRODUCTION'?d.productionApprovedById:d.qaApprovedById))throw new ConflictException('This department has already reviewed this version');
  if((reviewerRole==='PRODUCTION'?d.qaApprovedById:d.productionApprovedById)===actor.id)throw new ForbiddenException('Production and QA approvals require different people');
  if(!input.evidenceReference)throw new BadRequestException('Sign-off evidence reference is required');
  await this.validateForReview(tx,productId,kind,id);
  await tx.definitionReview.create({data:{kind,reviewerRole,actorId:actor.id,decision:action==='reject'?'REJECTED':'APPROVED',reason:input.reason,evidenceReference:input.evidenceReference,idempotencyKey:input.idempotencyKey,bomId:kind==='BOM'?id:null,templateId:kind==='TEMPLATE'?id:null,specificationId:kind==='QC'?id:null}});
  const both=reviewerRole==='PRODUCTION'?d.qaApprovedById:d.productionApprovedById;
  const status=action==='reject'?'REJECTED':both?'APPROVED':'IN_REVIEW';
  await update(tx,kind,id,{status,...(action==='reject'?{}:reviewerRole==='PRODUCTION'?{productionApprovedById:actor.id}:{qaApprovedById:actor.id}),...(status==='APPROVED'?{approvedAt:new Date()}:{})});return {id,kind:names[kind],prior:d.status,status};
 });return this.detail(productId);
 }
}
