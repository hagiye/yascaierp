import { demoTenantOwnership } from './tenant-fixture.js';
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID,randomBytes } from 'node:crypto';
import { Module,type Type } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { batchViewSchema,materialRequestViewSchema,type Role } from '@yascai/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { AuthModule } from '../../src/auth/auth.module.js';
import { MaterialsModule } from '../../src/materials/materials.module.js';
import { ManufacturingModule } from '../../src/manufacturing/manufacturing.module.js';
import { tokenHash } from '../../src/auth/password.js';
import { validateEnvironment } from '../../src/config.js';

// This fixture is reused by later stage-QC/final-release checks in the same isolated database.
export async function manufacturingFixture(databaseUrl:string,p:PrismaClient,extra:Type<unknown>[]=[],quantities:string[]=['2']){
 const origin='http://127.0.0.1:5173';class TestModule{}
 Module({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true,validate:env=>validateEnvironment({...env,NODE_ENV:'test',DATABASE_URL:databaseUrl,WEB_ORIGIN:origin})}),AuthModule,MaterialsModule,ManufacturingModule,...extra]})(TestModule);
 const app=await NestFactory.create(TestModule,{logger:false});app.setGlobalPrefix('api');await app.init();
 const key=()=>randomUUID();const reason='DEMO/UNAPPROVED isolated manufacturing fixture';const action=()=>({idempotencyKey:key(),reason});
 async function actor(roles:Role[]){const u=await p.user.create({data:{email:key()+'@manufacturing-demo.invalid',displayName:reason,active:true,developmentOnly:true,companyMemberships:{create:demoTenantOwnership}}});for(const role of roles)await p.roleAssignment.create({data:{userId:u.id,role,grantedById:u.id}});const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await p.authSession.create({data:{userId:u.id,tokenHash:tokenHash(token),csrfToken:csrf,expiresAt:new Date(Date.now()+3600000)}});return {id:u.id,cookie:'yascai_session='+token,csrf};}
 const prod=await actor(['PRODUCTION']),store=await actor(['STORE']),qc=await actor(['QC_TECHNICIAN']),qa=await actor(['QA_MANAGER']),admin=await actor(['ADMIN']),marketing=await actor(['MARKETING']);
 const http=()=>request(app.getHttpServer());const post=(who:typeof prod,path:string,body:object)=>http().post('/api'+path).set('Cookie',who.cookie).set('Origin',origin).set('X-CSRF-Token',who.csrf).send(body);const get=(who:typeof prod,path:string)=>http().get('/api'+path).set('Cookie',who.cookie);
 const product=await p.product.findUniqueOrThrow({where:{code:'DEMO-MATERIALS-PRODUCT'}});const bom=await p.bomRevision.findFirstOrThrow({where:{productId:product.id,status:'APPROVED'}});const sourceTemplate=await p.productionTemplateVersion.findFirstOrThrow({where:{productId:product.id,status:'APPROVED'}});const stageSpec=await p.qCSpecification.findFirstOrThrow({where:{productId:product.id,scope:'STAGE',status:'APPROVED'}});const final=await p.qCSpecification.findFirstOrThrow({where:{productId:product.id,scope:'FINAL',status:'APPROVED'}});
 const last=await p.productionTemplateVersion.aggregate({where:{productId:product.id},_max:{version:true}});
 const template=await p.productionTemplateVersion.create({data:{productId:product.id,createdById:prod.id,version:(last._max.version??sourceTemplate.version)+1,name:reason,demoOnly:false,stageDefinition_template:{create:[1,2].map(sequence=>({sequence,name:'DEMO stage '+sequence,instructions:reason,mandatoryQC:true,requiredRole:'PRODUCTION' as const,qcSpecificationId:stageSpec.id}))}}});
 await p.productionTemplateVersion.update({where:{id:template.id},data:{status:'IN_REVIEW'}});
 for(const [who,reviewerRole] of [[prod,'PRODUCTION'],[qa,'QA_MANAGER']] as const)await p.definitionReview.create({data:{kind:'TEMPLATE',templateId:template.id,actorId:who.id,reviewerRole,decision:'APPROVED',reason,evidenceReference:reason,idempotencyKey:key()}});
 await p.productionTemplateVersion.update({where:{id:template.id},data:{status:'APPROVED',qaApprovedById:qa.id,productionApprovedById:prod.id,approvedAt:new Date()}});
 const customer=await p.customer.findUniqueOrThrow({where:{code:'DEMO-MATERIALS-CUSTOMER'}});const contract=await p.contractReference.findFirstOrThrow({where:{customerId:customer.id}});
 const order=(await post(marketing,'/orders',{idempotencyKey:key(),reference:'DEMO-MFG-'+key(),customerId:customer.id,contractId:contract.id,requirements:reason,deliveryDueAt:new Date(Date.now()+86400000).toISOString(),items:quantities.map(quantity=>({productId:product.id,unitId:product.unitId,quantity}))}).expect(201)).body as {id:string;items:{id:string}[]};await post(prod,'/orders/'+order.id+'/accept',{...action(),expectedVersion:0}).expect(200);
 let demand=materialRequestViewSchema.parse((await post(prod,'/materials/requests',{...action(),orderItemId:order.items[0]!.id,bomId:bom.id}).expect(201)).body);demand=materialRequestViewSchema.parse((await post(prod,`/materials/requests/${demand.id}/prepare-batch`,{...action(),templateId:template.id,finalSpecificationId:final.id}).expect(200)).body);
 const batchId=demand.batch!.id;const path='/manufacturing/batches/'+batchId;
 const issue=async()=>{const lot=await p.rawMaterialLot.findFirstOrThrow({where:{materialId:demand.lines[0]!.material.id,status:'RELEASED',onHandQuantity:{gte:'10'},incomingSpecificationId:null},orderBy:{createdAt:'desc'}});demand=materialRequestViewSchema.parse((await post(store,`/materials/requests/${demand.id}/reservations`,{...action(),lineId:demand.lines[0]!.id,lotId:lot.id,quantity:demand.lines[0]!.quantity}).expect(201)).body);await post(store,'/materials/reservations/'+demand.reservations[0]!.id+'/issue',action()).expect(200);};
 const complete=()=>({...action(),operator:reason,quantity:'2',completedAt:new Date().toISOString(),measurements:[{name:'DEMO process reading',value:'1.500001',unit:'DEMO unit'}],deviations:'DEMO/UNAPPROVED no deviation'});
 return {app,p,prod,store,qc,qa,admin,post,get,http,action,complete,batchId,path,demand,issue,actor,reason};
}
export async function verifyManufacturingHttp(databaseUrl:string,p:PrismaClient){
 const f=await manufacturingFixture(databaseUrl,p);const {app,prod,store,qc,admin,post,get,http,action,complete,batchId,path}=f;
 try{
  await http().get('/api/manufacturing/batches').expect(401);for(const who of [store,qc,admin])await post(who,path+'/initialize',action()).expect(403);
  await post(prod,path+'/initialize',action()).expect(409);assert.equal(await p.batchStage.count({where:{batchId}}),0);
  await f.issue();const initialize=action();const races=await Promise.all([post(prod,path+'/initialize',initialize),post(prod,path+'/initialize',initialize)]);assert.deepEqual(races.map(r=>r.status),[200,200]);let batch=batchViewSchema.parse(races[0]!.body);assert.equal(batch.stages.length,2);assert.equal(batch.stages[0]!.checks.length,1);assert.equal(batch.id,batchId);assert.equal(await p.frozenQCCheck.count({where:{batchId,scope:'FINAL'}}),1);await post(prod,path+'/initialize',action()).expect(409);
  const first=path+'/stages/'+batch.stages[0]!.id;const next=path+'/stages/'+batch.stages[1]!.id;
  await post(prod,next+'/start',action()).expect(409);await post(prod,first+'/submit',complete()).expect(409);await post(admin,first+'/start',action()).expect(403);
  const startRaces=await Promise.all([post(prod,first+'/start',action()),post(prod,first+'/start',action())]);assert.deepEqual(startRaces.map(r=>r.status).sort(),[200,409]);
  await post(prod,first+'/submit',{...complete(),status:'PASSED'}).expect(400);await post(prod,first+'/submit',{...complete(),completedAt:'2000-01-01T00:00:00Z'}).expect(400);
  const submission=complete();batch=batchViewSchema.parse((await post(prod,first+'/submit',submission).expect(200)).body);await post(prod,first+'/submit',submission).expect(200);assert.equal(batch.stages[0]!.status,'AWAITING_QC');assert.equal(batch.stages[0]!.executions[0]!.quantity,'2');assert.equal(batch.stages[1]!.startAllowed,false);await post(prod,next+'/start',action()).expect(409);
  await assert.rejects(()=>p.stageExecution.updateMany({where:{stageId:batch.stages[0]!.id},data:{operator:'tampered'}}));
  // Prompt 09 also prevents a direct database status from bypassing evidence.
  await assert.rejects(()=>p.batchStage.update({where:{id:batch.stages[0]!.id},data:{status:'PASSED'}}));await post(prod,next+'/start',action()).expect(409);
  assert.ok((await get(qc,'/order-notifications').expect(200)).body.items.some((n:{link:string})=>n.link===path));
 }finally{await app.close();}
}
