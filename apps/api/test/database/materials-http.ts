import { demoTenantOwnership } from './tenant-fixture.js';
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID,randomBytes } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { materialRequestViewSchema,materialsOverviewSchema,type Role } from '@yascai/shared';
import type { PrismaClient,DefinitionKind } from '../../src/generated/prisma/client.js';
import { AuthModule } from '../../src/auth/auth.module.js';
import { MaterialsModule } from '../../src/materials/materials.module.js';
import { tokenHash } from '../../src/auth/password.js';
import { validateEnvironment } from '../../src/config.js';
import { OrderNotifications } from '../../src/orders/notifications.js';

export async function verifyMaterialsHttp(databaseUrl:string,p:PrismaClient){
 const origin='http://127.0.0.1:5173';class TestModule{}
 Module({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true,validate:env=>validateEnvironment({...env,NODE_ENV:'test',DATABASE_URL:databaseUrl,WEB_ORIGIN:origin})}),AuthModule,MaterialsModule]})(TestModule);
 const app=await NestFactory.create(TestModule,{logger:false});app.setGlobalPrefix('api');await app.init();
 try{
  const key=()=>randomUUID();const reason='DEMO/UNAPPROVED isolated inventory fixture';
  async function actor(name:string,role:Role){const u=await p.user.create({data:{email:name+'@materials-demo.invalid',displayName:reason,active:true,developmentOnly:true,companyMemberships:{create:demoTenantOwnership}}});await p.roleAssignment.create({data:{userId:u.id,role,grantedById:u.id}});const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await p.authSession.create({data:{userId:u.id,tokenHash:tokenHash(token),csrfToken:csrf,expiresAt:new Date(Date.now()+3600000)}});return {id:u.id,cookie:'yascai_session='+token,csrf};}
  const prod=await actor('production','PRODUCTION'),store=await actor('store','STORE'),qa=await actor('qa','QA_MANAGER'),qc=await actor('qc','QC_TECHNICIAN'),marketing=await actor('marketing','MARKETING'),admin=await actor('admin','ADMIN'),procurement=await actor('procurement','PROCUREMENT');
  const http=()=>request(app.getHttpServer());const post=(who:typeof prod,path:string,body:object)=>http().post('/api'+path).set('Cookie',who.cookie).set('Origin',origin).set('X-CSRF-Token',who.csrf).send(body);const get=(who:typeof prod,path:string)=>http().get('/api'+path).set('Cookie',who.cookie);
  const action=()=>({idempotencyKey:key(),reason});
  // Simulated approved flags exist only in this disposable database, never in a seed.
  async function approve(kind:DefinitionKind,id:string){
   const update=async(data:{status?:'IN_REVIEW'|'APPROVED';qaApprovedById?:string;productionApprovedById?:string;approvedAt?:Date})=>kind==='BOM'?p.bomRevision.update({where:{id},data}):kind==='TEMPLATE'?p.productionTemplateVersion.update({where:{id},data}):p.qCSpecification.update({where:{id},data});
   await update({status:'IN_REVIEW'});
   for(const [who,reviewerRole] of [[prod,'PRODUCTION'],[qa,'QA_MANAGER']] as const)await p.definitionReview.create({data:{kind,...(kind==='BOM'?{bomId:id}:kind==='TEMPLATE'?{templateId:id}:{specificationId:id}),actorId:who.id,reviewerRole,decision:'APPROVED',reason,evidenceReference:reason,idempotencyKey:key()}});
   await update({status:'APPROVED',qaApprovedById:qa.id,productionApprovedById:prod.id,approvedAt:new Date()});
  }
  const kg=await p.unit.create({data:{code:'DEMO-MAT-KG',name:reason,dimension:'mass'}}),tonne=await p.unit.create({data:{code:'DEMO-MAT-T',name:reason,dimension:'mass'}}),gram=await p.unit.create({data:{code:'DEMO-MAT-G',name:reason,dimension:'mass'}});
  const conversion=await p.unitConversion.create({data:{fromUnitId:kg.id,toUnitId:tonne.id,factor:'0.001'}});await p.unitConversion.create({data:{fromUnitId:gram.id,toUnitId:kg.id,factor:'0.001'}});
  const material=await p.rawMaterial.create({data:{code:'DEMO-MATERIALS-RAW',name:reason,unitId:kg.id,demoOnly:false}});
  const product=await p.product.create({data:{code:'DEMO-MATERIALS-PRODUCT',name:reason,category:'PET',unitId:kg.id}});
  const bom=await p.bomRevision.create({data:{productId:product.id,createdById:prod.id,revision:1,unitId:tonne.id,baseQuantity:'1',yieldFactor:'0.8',demoOnly:false,bomLine_bom:{create:{materialId:material.id,lineNumber:1,unitId:gram.id,quantity:'500000'}}}});await approve('BOM',bom.id);
  const check={code:'DEMO-INCOMING',methodReference:reason,kind:'QUANTITATIVE' as const,mandatory:true,lowerLimit:'1',upperLimit:'2',sampleRule:reason,requiredRole:'QC_TECHNICIAN' as const,unitId:kg.id};
  const incoming=await p.qCSpecification.create({data:{materialId:material.id,createdById:prod.id,code:'DEMO-INCOMING',version:1,scope:'INCOMING',demoOnly:false,qCCheckDefinition_specification:{create:check}}});await approve('QC',incoming.id);
  const stage=await p.qCSpecification.create({data:{productId:product.id,createdById:prod.id,code:'DEMO-STAGE',version:1,scope:'STAGE',demoOnly:false,qCCheckDefinition_specification:{create:check}}});await approve('QC',stage.id);
  const final=await p.qCSpecification.create({data:{productId:product.id,createdById:prod.id,code:'DEMO-FINAL',version:1,scope:'FINAL',demoOnly:false,qCCheckDefinition_specification:{create:check}}});await approve('QC',final.id);
  const template=await p.productionTemplateVersion.create({data:{productId:product.id,createdById:prod.id,version:1,name:reason,demoOnly:false,stageDefinition_template:{create:{sequence:1,name:reason,instructions:reason,mandatoryQC:true,requiredRole:'PRODUCTION',qcSpecificationId:stage.id}}}});await approve('TEMPLATE',template.id);
  const customer=await p.customer.create({data:{code:'DEMO-MATERIALS-CUSTOMER',name:reason}});const contract=await p.contractReference.create({data:{customerId:customer.id,reference:reason,approvedAt:new Date(),approvedById:marketing.id,approvalEvidence:reason}});
  async function order(accept=true){const o=(await post(marketing,'/orders',{idempotencyKey:key(),reference:'DEMO-MAT-'+key(),customerId:customer.id,contractId:contract.id,requirements:reason,deliveryDueAt:new Date(Date.now()+86400000).toISOString(),items:[{productId:product.id,unitId:kg.id,quantity:'100'}]}).expect(201)).body as {id:string;items:{id:string}[]};if(accept)await post(prod,'/orders/'+o.id+'/accept',{...action(),expectedVersion:0}).expect(200);return o;}
  const unaccepted=await order(false);await post(prod,'/materials/requests',{...action(),orderItemId:unaccepted.items[0]!.id,bomId:bom.id}).expect(409);
  const o1=await order(),o2=await order();const input={...action(),orderItemId:o1.items[0]!.id,bomId:bom.id};
  await http().get('/api/materials').expect(401);await get(marketing,'/materials').expect(403);for(const who of [store,admin,procurement])await post(who,'/materials/requests',input).expect(403);
  await post(prod,'/materials/requests',{...input,status:'APPROVED'}).expect(400);
  const demoBom=await p.bomRevision.findFirstOrThrow({where:{demoOnly:true}});await post(prod,'/materials/requests',{...input,bomId:demoBom.id}).expect(409);
  const draftBom=await p.bomRevision.create({data:{productId:product.id,createdById:prod.id,revision:2,unitId:kg.id,baseQuantity:'1',yieldFactor:'1',demoOnly:false,bomLine_bom:{create:{materialId:material.id,lineNumber:1,unitId:kg.id,quantity:'1'}}}});
  await post(prod,'/materials/requests',{...input,bomId:draftBom.id}).expect(409);
  const simultaneous=await Promise.all([post(prod,'/materials/requests',input),post(prod,'/materials/requests',input)]);assert.deepEqual(simultaneous.map(r=>r.status),[201,201]);let d1=materialRequestViewSchema.parse(simultaneous[0]!.body);assert.equal(d1.id,simultaneous[1]!.body.id);assert.equal(d1.lines[0]!.quantity,'62.5');assert.equal(d1.lines[0]!.shortage,'62.5');
  await post(prod,'/materials/requests',{...input,...action()}).expect(409);await post(prod,'/materials/requests',{...input,reason:'changed'}).expect(409);
  const d2=materialRequestViewSchema.parse((await post(prod,'/materials/requests',{...action(),orderItemId:o2.items[0]!.id,bomId:bom.id}).expect(201)).body);
  await post(store,`/materials/requests/${d2.id}/reservations`,{...action(),lineId:d2.lines[0]!.id,lotId:key(),quantity:'1'}).expect(409);
  const allocation={...action(),templateId:template.id,finalSpecificationId:final.id};await post(store,`/materials/requests/${d1.id}/prepare-batch`,allocation).expect(403);
  d1=materialRequestViewSchema.parse((await post(prod,`/materials/requests/${d1.id}/prepare-batch`,allocation).expect(200)).body);await post(prod,`/materials/requests/${d1.id}/prepare-batch`,allocation).expect(200);await post(prod,`/materials/requests/${d2.id}/prepare-batch`,{...allocation,...action()}).expect(200);
  assert.equal(await p.batchStage.count({where:{batchId:d1.batch!.id}}),0);assert.deepEqual((await p.productionBatch.findUniqueOrThrow({where:{id:d1.batch!.id}})).bomSnapshot,d1.bomSnapshot);
  await p.unitConversion.update({where:{id:conversion.id},data:{factor:'0.002'}});assert.deepEqual(materialRequestViewSchema.parse((await get(store,'/materials/requests/'+d1.id).expect(200)).body).bomSnapshot,d1.bomSnapshot);
  const supplier=await p.supplier.create({data:{code:'DEMO-MAT-SUPPLIER',name:reason}});const purchase=await p.purchaseRequest.create({data:{supplierId:supplier.id,reference:'DEMO-PR-'+key(),idempotencyKey:key(),createdById:procurement.id,currency:'ETB',purchaseRequestLine_request:{create:{lineNumber:1,materialId:material.id,unitId:kg.id,quantity:'1000',estimatedUnitCost:'1',estimatedLandedCost:'1',needAt:new Date()}}},include:{purchaseRequestLine_request:true}});
  const source=await p.qCCheckDefinition.findFirstOrThrow({where:{specificationId:incoming.id}});
  async function lot(mode:'pass'|'quarantine'|'missing'|'failed'|'pending'|'out-of-limits'){
   const receipt=await p.goodsReceipt.create({data:{reference:'DEMO-GR-'+key(),idempotencyKey:key(),receivedById:store.id,receivedAt:new Date(),goodsReceiptLine_receipt:{create:{lineNumber:1,purchaseLineId:purchase.purchaseRequestLine_request[0]!.id,unitId:kg.id,quantity:'100'}}},include:{goodsReceiptLine_receipt:true}});
   const l=await p.rawMaterialLot.create({data:{reference:'DEMO-LOT-'+key(),receiptLineId:receipt.goodsReceiptLine_receipt[0]!.id,materialId:material.id,unitId:kg.id,receivedQuantity:'100',onHandQuantity:'100',status:mode==='quarantine'?'QUARANTINED':'RELEASED'}});
   if(mode==='missing')return l;
   const frozen=await p.frozenQCCheck.create({data:{...check,scope:'INCOMING',rawLotId:l.id,sourceCheckId:source.id,specificationVersion:1}});
   const a=await p.qCAttempt.create({data:{reference:'DEMO-QC-'+key(),attemptNumber:1,scope:'INCOMING',rawLotId:l.id,sampleIdentity:reason,instrumentReference:reason,observedAt:new Date(),recordedById:qc.id}});
   await p.qCResult.create({data:{attemptId:a.id,checkId:frozen.id,outcome:mode==='failed'?'FAIL':mode==='pending'?'PENDING':'PASS',numericValue:mode==='out-of-limits'?'9':'1.5',evidence:{label:reason}}});
   if(mode!=='pending')await p.qCReview.create({data:{attemptId:a.id,reviewerId:qc.id,outcome:mode==='failed'?'FAIL':'PASS',reason}});return l;
  }
  for(const mode of ['quarantine','missing','failed','pending','out-of-limits'] as const){const bad=await lot(mode);await post(store,`/materials/requests/${d1.id}/reservations`,{...action(),lineId:d1.lines[0]!.id,lotId:bad.id,quantity:'1'}).expect(409);}
  const good=await lot('pass');const reserve1={...action(),lineId:d1.lines[0]!.id,lotId:good.id,quantity:'60'};const reserve2={...action(),lineId:d2.lines[0]!.id,lotId:good.id,quantity:'60'};
  for(const quantity of ['NaN','-1','0','0.0000001',1])await post(store,`/materials/requests/${d1.id}/reservations`,{...reserve1,quantity}).expect(400);
  await post(prod,`/materials/requests/${d1.id}/reservations`,reserve1).expect(403);await post(admin,`/materials/requests/${d1.id}/reservations`,reserve1).expect(403);
  await post(store,`/materials/requests/${d1.id}/reservations`,{...reserve1,quantity:'101'}).expect(409);
  await post(store,`/materials/requests/${d1.id}/reservations`,{...reserve1,quantity:'63'}).expect(409);
  const races=await Promise.all([post(store,`/materials/requests/${d1.id}/reservations`,reserve1),post(store,`/materials/requests/${d2.id}/reservations`,reserve2)]);assert.deepEqual(races.map(r=>r.status).sort(),[201,409]);
  const winner=materialRequestViewSchema.parse(races.find(r=>r.status===201)!.body);const winInput=winner.id===d1.id?reserve1:reserve2;await post(store,`/materials/requests/${winner.id}/reservations`,winInput).expect(201);assert.equal((await p.rawMaterialLot.findUniqueOrThrow({where:{id:good.id}})).reservedQuantity.toFixed(),'60');
  const overview=materialsOverviewSchema.parse((await get(procurement,'/materials').expect(200)).body);assert.equal(overview.shortages.filter(s=>s.material===reason).reduce((n,s)=>n+Number(s.quantity),0),25);
  const reservation=winner.reservations[0]!;const issue={...action()};await post(prod,`/materials/reservations/${reservation.id}/issue`,issue).expect(403);
  await p.rawMaterialLot.update({where:{id:good.id},data:{status:'QUARANTINED'}});await post(store,`/materials/reservations/${reservation.id}/issue`,issue).expect(409);
  const held=materialRequestViewSchema.parse((await get(store,'/materials/requests/'+winner.id).expect(200)).body);assert.equal(held.lines[0]!.blockedReserved,'60');assert.equal(held.lines[0]!.shortage,'62.5');
  await p.rawMaterialLot.update({where:{id:good.id},data:{status:'RELEASED'}});
  const issued=await Promise.all([post(store,`/materials/reservations/${reservation.id}/issue`,issue),post(store,`/materials/reservations/${reservation.id}/issue`,issue)]);assert.deepEqual(issued.map(r=>r.status),[200,200]);await post(store,`/materials/reservations/${reservation.id}/issue`,action()).expect(409);
  const balance=await p.rawMaterialLot.findUniqueOrThrow({where:{id:good.id}});assert.equal(balance.onHandQuantity.toFixed(),'40');assert.equal(balance.reservedQuantity.toFixed(),'0');assert.equal(await p.rawStockMovement.count({where:{reservationId:reservation.id,kind:'ISSUE'}}),1);
  await assert.rejects(()=>p.rawStockMovement.updateMany({where:{reservationId:reservation.id},data:{reason:'tamper'}}));await assert.rejects(()=>p.materialRequestLine.update({where:{id:d1.lines[0]!.id},data:{quantity:'99'}}));await assert.rejects(()=>p.materialRequest.update({where:{id:d1.id},data:{bomSnapshot:{tamper:true}}}));
  const event=await p.outboxEvent.findUniqueOrThrow({where:{deduplicationKey:'orders:'+issue.idempotencyKey}});assert.equal(event.eventType,'MATERIAL_ISSUED');assert.ok(await p.notification.count({where:{eventId:event.id,recipientId:store.id}}));assert.ok((await get(procurement,'/order-notifications').expect(200)).body.items.some((n:{link:string})=>n.link.includes('/materials/requests/')));
  // A transactional notification failure rolls back stock, reservation and audit together.
  const rest={...action(),lineId:winner.lines[0]!.id,lotId:good.id,quantity:'1'};const next=materialRequestViewSchema.parse((await post(store,`/materials/requests/${winner.id}/reservations`,rest).expect(201)).body);const r2=next.reservations.find(r=>r.status==='ACTIVE')!;const failedIssue=action();
  await p.$executeRawUnsafe(`CREATE FUNCTION fail_material_notification() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'DEMO/UNAPPROVED injected failure'; END $$`);await p.$executeRawUnsafe('CREATE TRIGGER fail_material_notification BEFORE INSERT ON "Notification" FOR EACH ROW EXECUTE FUNCTION fail_material_notification()');
  try{await post(store,`/materials/reservations/${r2.id}/issue`,failedIssue).expect(500);assert.equal((await p.stockReservation.findUniqueOrThrow({where:{id:r2.id}})).status,'ACTIVE');assert.equal((await p.rawMaterialLot.findUniqueOrThrow({where:{id:good.id}})).onHandQuantity.toFixed(),'40');}finally{await p.$executeRawUnsafe('DROP TRIGGER fail_material_notification ON "Notification"');await p.$executeRawUnsafe('DROP FUNCTION fail_material_notification()');}
  await post(store,`/materials/reservations/${r2.id}/issue`,failedIssue).expect(200);
  await app.get(OrderNotifications).retryOnce();
 }finally{await app.close();}
}
