import { demoTenantOwnership } from './tenant-fixture.js';
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID,randomBytes } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { productDetailSchema,productListSchema,type Role,type DefinitionKind } from '@yascai/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { AuthModule } from '../../src/auth/auth.module.js';
import { CatalogModule } from '../../src/catalog/catalog.module.js';
import { seedDemoCatalog,demoRoutes } from '../../src/catalog/demo.js';
import { assertProductionEligible } from '../../src/catalog/eligibility.js';
import { tokenHash } from '../../src/auth/password.js';
import { validateEnvironment } from '../../src/config.js';

export async function verifyCatalogHttp(databaseUrl:string,prisma:PrismaClient){
 const origin='http://127.0.0.1:5173';class TestModule {}
 Module({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true,validate:env=>validateEnvironment({...env,NODE_ENV:'test',DATABASE_URL:databaseUrl,WEB_ORIGIN:origin})}),AuthModule,CatalogModule]})(TestModule);
 const app=await NestFactory.create(TestModule,{logger:false});app.setGlobalPrefix('api');await app.init();
 try {
  async function actor(name:string,roles:Role[]){const user=await prisma.user.create({data:{email:name+'@catalog-demo.invalid',displayName:'DEMO/UNAPPROVED '+name,active:true,developmentOnly:true,companyMemberships:{create:demoTenantOwnership}}});for(const role of roles)await prisma.roleAssignment.create({data:{userId:user.id,role,grantedById:user.id}});const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await prisma.authSession.create({data:{userId:user.id,tokenHash:tokenHash(token),csrfToken:csrf,expiresAt:new Date(Date.now()+3600000)}});return {id:user.id,cookie:'yascai_session='+token,csrf};}
  const prod=await actor('production',['PRODUCTION']),qa=await actor('qa',['QA_MANAGER']),admin=await actor('admin',['ADMIN']),marketing=await actor('marketing',['MARKETING']),dual=await actor('dual',['PRODUCTION','QA_MANAGER']);
  const http=()=>request(app.getHttpServer());
  const post=(who:typeof prod,path:string,body:object)=>http().post('/api/products'+path).set('Cookie',who.cookie).set('Origin',origin).set('X-CSRF-Token',who.csrf).send(body);
  const get=(path:string)=>http().get('/api/products'+path).set('Cookie',prod.cookie);
  const action=(p:string,k:DefinitionKind,id:string,name:string)=>`/${p}/definitions/${k}/${id}/${name}`;
  const key=()=>randomUUID();const reason='DEMO/UNAPPROVED isolated test fixture';const review=()=>({idempotencyKey:key(),reason,evidenceReference:'DEMO/UNAPPROVED test sign-off reference; not a real SOP'});
  await seedDemoCatalog(prisma,prod.id);await seedDemoCatalog(prisma,prod.id);
  await http().get('/api/products').expect(401);
  const products=productListSchema.parse((await get('').expect(200)).body);assert.equal(products.length,6);assert.equal(new Set(products.map(p=>p.category)).size,6);
  for(const route of demoRoutes){const p=products.find(p=>p.code===route.code)!;const d=productDetailSchema.parse((await get('/'+p.id).expect(200)).body);assert.equal(d.boms.length,1);assert.equal(d.templates.length,1);assert.equal(d.specifications.length,9);assert.deepEqual(d.templates[0]!.stages.map(s=>s.name),route.stages);assert.equal(d.specifications.filter(s=>s.scope==='STAGE').length,8);for(const v of [...d.boms,...d.templates,...d.specifications]){assert.equal(v.demoOnly,true);assert.equal(v.status,'DRAFT');}assert.equal(d.templates[0]!.stages.every(s=>s.mandatoryQC),true);}
  const p=products[0]!;let detail=productDetailSchema.parse((await get('/'+p.id).expect(200)).body);
  const demoBom=detail.boms[0]!;const demoTemplate=detail.templates[0]!;const demoFinal=detail.specifications.find(q=>q.scope==='FINAL')!;
  await post(prod,action(p.id,'BOM',demoBom.id,'submit'),{idempotencyKey:key(),reason}).expect(409);
  await post(qa,action(p.id,'BOM',demoBom.id,'approve-qa'),review()).expect(409);
  await post(admin,action(p.id,'BOM',demoBom.id,'approve-qa'),review()).expect(403);
  const cloneRequest={idempotencyKey:key(),reason};await post(prod,action(p.id,'BOM',demoBom.id,'clone'),cloneRequest).expect(201);detail=productDetailSchema.parse((await post(prod,action(p.id,'BOM',demoBom.id,'clone'),cloneRequest).expect(201)).body);assert.equal(detail.boms.length,2);assert.equal(detail.boms[0]!.number,2);assert.equal(detail.boms[0]!.demoOnly,true);assert.equal(detail.boms[1]!.id,demoBom.id);
  await post(prod,action(p.id,'BOM',demoBom.id,'clone'),{...cloneRequest,reason:'Changed request'}).expect(409);
  const other=products[1]!;await post(prod,action(other.id,'BOM',demoBom.id,'clone'),{idempotencyKey:key(),reason}).expect(404);
  assert.equal(productDetailSchema.parse((await get('/'+other.id).expect(200)).body).boms.length,1);
  const demoQC=detail.specifications[0]!;const clonedQC=productDetailSchema.parse((await post(prod,action(p.id,'QC',demoQC.id,'clone'),{idempotencyKey:key(),reason}).expect(201)).body);assert.equal(clonedQC.specifications.filter(q=>q.code===demoQC.code).length,2);assert.equal(clonedQC.specifications.filter(q=>q.code!==demoQC.code).every(q=>q.number===1),true);
  const clonedTemplate=productDetailSchema.parse((await post(prod,action(p.id,'TEMPLATE',demoTemplate.id,'clone'),{idempotencyKey:key(),reason}).expect(201)).body);assert.equal(clonedTemplate.templates[0]!.number,2);assert.deepEqual(clonedTemplate.templates[0]!.stages.map(s=>s.qcSpecificationId),demoTemplate.stages.map(s=>s.qcSpecificationId));
  const options=(await get('/options').expect(200)).body as {units:{id:string}[];materials:{id:string;unitId:string}[]};const unit=p.unit.id;const demoMaterial=options.materials[0]!;const material=await prisma.rawMaterial.create({data:{code:'APPROVAL-TEST-MATERIAL',name:'DEMO/UNAPPROVED simulated non-demo material (isolated fixture)',unitId:unit,demoOnly:false}});
  const productInput={idempotencyKey:key(),code:'DEMO-TEST-RECORD',name:'DEMO/UNAPPROVED structural fixture',category:'PET',unitId:unit};await post(marketing,'',productInput).expect(403);await post(prod,'',productInput).expect(201);await post(prod,'',productInput).expect(201);await post(prod,'',{...productInput,category:'WOOD'}).expect(409);
  // Non-demo flags below exercise the real approval path in this disposable DB.
  // Fixture names/evidence remain DEMO/UNAPPROVED and are never deployed.
  const bomInput={idempotencyKey:key(),demoOnly:false,unitId:unit,baseQuantity:'1',yieldFactor:'1',lines:[{materialId:material.id,unitId:material.unitId,quantity:'0.123456'}]};
  await post(prod,'/'+p.id+'/boms',{...bomInput,lines:[{materialId:demoMaterial.id,unitId:demoMaterial.unitId,quantity:'1'}]}).expect(400);
  await post(prod,'/'+p.id+'/boms',{...bomInput,status:'APPROVED'}).expect(400);
  const createBom=await post(prod,'/'+p.id+'/boms',bomInput).expect(201);const bom=productDetailSchema.parse(createBom.body).boms[0]!;
  await post(prod,action(p.id,'BOM',bom.id,'approve-production'),review()).expect(409);
  await post(prod,action(p.id,'BOM',bom.id,'submit'),{idempotencyKey:key(),reason}).expect(201);
  await post(marketing,action(p.id,'BOM',bom.id,'approve-production'),review()).expect(403);
  await post(admin,action(p.id,'BOM',bom.id,'approve-production'),review()).expect(403);
  await post(prod,action(p.id,'BOM',bom.id,'approve-qa'),review()).expect(403);
  const prodReview=review();const once=productDetailSchema.parse((await post(prod,action(p.id,'BOM',bom.id,'approve-production'),prodReview).expect(201)).body);assert.equal(once.boms[0]!.status,'IN_REVIEW');await post(prod,action(p.id,'BOM',bom.id,'approve-production'),prodReview).expect(201);
  const approved=productDetailSchema.parse((await post(qa,action(p.id,'BOM',bom.id,'approve-qa'),review()).expect(201)).body);assert.equal(approved.boms[0]!.status,'APPROVED');assert.equal(approved.boms[0]!.reviews.length,2);
  await post(qa,action(p.id,'BOM',bom.id,'approve-qa'),review()).expect(409);
  const [r1,r2]=await Promise.all([post(prod,action(p.id,'BOM',bom.id,'clone'),{idempotencyKey:key(),reason}),post(prod,action(p.id,'BOM',bom.id,'clone'),{idempotencyKey:key(),reason})]);assert.equal(r1.status,201);assert.equal(r2.status,201);detail=productDetailSchema.parse((await get('/'+p.id).expect(200)).body);assert.equal(new Set(detail.boms.map(b=>b.number)).size,detail.boms.length);assert.equal(detail.boms.find(b=>b.id===bom.id)!.status,'APPROVED');
  const another=detail.boms[0]!;await post(prod,action(p.id,'BOM',another.id,'submit'),{idempotencyKey:key(),reason}).expect(201);await post(dual,action(p.id,'BOM',another.id,'approve-production'),review()).expect(201);await post(dual,action(p.id,'BOM',another.id,'approve-qa'),review()).expect(403);await post(qa,action(p.id,'BOM',another.id,'reject'),review()).expect(201);await post(qa,action(p.id,'BOM',another.id,'approve-qa'),review()).expect(409);
  const parallel=detail.boms[1]!;await post(prod,action(p.id,'BOM',parallel.id,'submit'),{idempotencyKey:key(),reason}).expect(201);const results=await Promise.all([post(prod,action(p.id,'BOM',parallel.id,'approve-production'),review()),post(qa,action(p.id,'BOM',parallel.id,'approve-qa'),review())]);assert.deepEqual(results.map(r=>r.status),[201,201]);assert.equal((await prisma.bomRevision.findUniqueOrThrow({where:{id:parallel.id}})).status,'APPROVED');
  const check={code:'DEMO_CHECK',methodReference:reason,kind:'QUANTITATIVE',mandatory:true,lowerLimit:'1.000001',upperLimit:'2.000001',expectedValue:null,sampleRule:reason,requiredRole:'QC_TECHNICIAN',unitId:unit};
  await post(prod,'/'+p.id+'/specifications',{idempotencyKey:key(),code:'DEMO_VALIDATION',scope:'STAGE',demoOnly:false,checks:[{...check,lowerLimit:'3'}]}).expect(400);
  await post(prod,'/'+p.id+'/specifications',{idempotencyKey:key(),code:'DEMO_VALIDATION',scope:'STAGE',demoOnly:false,checks:[{...check,requiredRole:'PRODUCTION'}]}).expect(400);
  async function approveDefinition(kind:DefinitionKind,id:string){await post(prod,action(p.id,kind,id,'submit'),{idempotencyKey:key(),reason}).expect(201);await post(qa,action(p.id,kind,id,'approve-qa'),review()).expect(201);await post(prod,action(p.id,kind,id,'approve-production'),review()).expect(201);}
  const qcPayload={idempotencyKey:key(),code:'DEMO_APPROVAL_TEST',scope:'STAGE',demoOnly:false,checks:[check]};let qcDetail=productDetailSchema.parse((await post(prod,'/'+p.id+'/specifications',qcPayload).expect(201)).body);const spec=qcDetail.specifications.find(q=>q.code===qcPayload.code)!;
  const templatePayload={idempotencyKey:key(),name:reason,demoOnly:false,stages:[{name:reason,instructions:reason,mandatoryQC:true,requiredRole:'PRODUCTION',qcSpecificationId:spec.id}]};const t=productDetailSchema.parse((await post(prod,'/'+p.id+'/templates',templatePayload).expect(201)).body).templates[0]!;
  await post(prod,action(p.id,'TEMPLATE',t.id,'submit'),{idempotencyKey:key(),reason}).expect(409);await approveDefinition('QC',spec.id);await approveDefinition('TEMPLATE',t.id);
  qcDetail=productDetailSchema.parse((await post(prod,'/'+p.id+'/specifications',{...qcPayload,idempotencyKey:key(),scope:'FINAL',code:'DEMO_FINAL_APPROVAL_TEST'}).expect(201)).body);const final=qcDetail.specifications.find(q=>q.code==='DEMO_FINAL_APPROVAL_TEST')!;await approveDefinition('QC',final.id);
  await assert.rejects(()=>assertProductionEligible(prisma,{productId:p.id,bomId:demoBom.id,templateId:demoTemplate.id,finalSpecificationId:demoFinal.id}));
  await assertProductionEligible(prisma,{productId:p.id,bomId:bom.id,templateId:t.id,finalSpecificationId:final.id});
  await assert.rejects(()=>prisma.bomRevision.update({where:{id:bom.id},data:{baseQuantity:'2'}}));await assert.rejects(()=>prisma.qCCheckDefinition.updateMany({where:{specificationId:spec.id},data:{lowerLimit:'0'}}));await assert.rejects(()=>prisma.definitionReview.deleteMany({where:{bomId:bom.id}}));
  assert.ok(await prisma.outboxEvent.count({where:{eventType:'DEFINITION_APPROVE-QA'}}));
  // A direct SQL/Prisma live-start attempt cannot bypass demo designation.
  const customer=await prisma.customer.create({data:{code:'DEMO-CATALOG-CUSTOMER',name:reason}});const contract=await prisma.contractReference.create({data:{customerId:customer.id,reference:'DEMO-CATALOG-CONTRACT'}});const order=await prisma.salesOrder.create({data:{customerId:customer.id,contractId:contract.id,createdById:prod.id,reference:'DEMO-CATALOG-ORDER',idempotencyKey:key(),deliveryDueAt:new Date()}});const item=await prisma.orderItem.create({data:{orderId:order.id,productId:p.id,unitId:unit,lineNumber:1,quantity:'1'}});
  const batch=await prisma.productionBatch.create({data:{reference:'DEMO-CATALOG-BATCH',idempotencyKey:key(),orderItemId:item.id,bomId:demoBom.id,templateId:demoTemplate.id,unitId:unit,createdById:prod.id,plannedQuantity:'1',bomSnapshot:{label:reason},templateSnapshot:{label:reason}}});await assert.rejects(()=>prisma.productionBatch.update({where:{id:batch.id},data:{status:'IN_PROGRESS'}}));
 } finally {await app.close();}
}
