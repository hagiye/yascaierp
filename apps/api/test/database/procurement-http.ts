import { demoTenantOwnership } from './tenant-fixture.js';
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID,randomBytes } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { purchaseDetailSchema,incomingLotViewSchema,incomingSpecViewSchema,materialRequestViewSchema,materialsOverviewSchema,type Role } from '@yascai/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { AuthModule } from '../../src/auth/auth.module.js';
import { ProcurementModule } from '../../src/procurement/procurement.module.js';
import { tokenHash } from '../../src/auth/password.js';
import { validateEnvironment } from '../../src/config.js';
import { OrderNotifications } from '../../src/orders/notifications.js';
import { D } from '../../src/materials/calculation.js';

export async function verifyProcurementHttp(databaseUrl:string,p:PrismaClient){
 const origin='http://127.0.0.1:5173';class TestModule{}
 Module({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true,validate:env=>validateEnvironment({...env,NODE_ENV:'test',DATABASE_URL:databaseUrl,WEB_ORIGIN:origin})}),AuthModule,ProcurementModule]})(TestModule);
 const app=await NestFactory.create(TestModule,{logger:false});app.setGlobalPrefix('api');await app.init();
 try{
  const key=()=>randomUUID(),reason='DEMO/UNAPPROVED isolated procurement fixture';const action=()=>({idempotencyKey:key(),reason});
  async function actor(name:string,roles:Role[]){const u=await p.user.create({data:{email:name+'@procurement-demo.invalid',displayName:reason,active:true,developmentOnly:true,companyMemberships:{create:demoTenantOwnership}}});for(const role of roles)await p.roleAssignment.create({data:{userId:u.id,role,grantedById:u.id}});const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await p.authSession.create({data:{userId:u.id,tokenHash:tokenHash(token),csrfToken:csrf,expiresAt:new Date(Date.now()+3600000)}});return {id:u.id,cookie:'yascai_session='+token,csrf};}
  const prod=await actor('production',['PRODUCTION']),qa=await actor('qa',['QA_MANAGER']),store=await actor('store',['STORE']),reviewer=await actor('reviewer',['QC_TECHNICIAN']),qc=await actor('qc',['QC_TECHNICIAN']),finance=await actor('finance',['FINANCE']),buyer=await actor('buyer',['PROCUREMENT']),admin=await actor('admin',['ADMIN']),marketing=await actor('marketing',['MARKETING']),dual=await actor('dual',['PROCUREMENT','FINANCE']);
  const http=()=>request(app.getHttpServer());const post=(who:typeof prod,path:string,body:object)=>http().post('/api'+path).set('Cookie',who.cookie).set('Origin',origin).set('X-CSRF-Token',who.csrf).send(body);const get=(who:typeof prod,path:string)=>http().get('/api'+path).set('Cookie',who.cookie);
  const product=await p.product.findUniqueOrThrow({where:{code:'DEMO-MATERIALS-PRODUCT'}});const material=await p.rawMaterial.findUniqueOrThrow({where:{code:'DEMO-MATERIALS-RAW'}});const unit=await p.unit.findUniqueOrThrow({where:{id:material.unitId}});const bom=await p.bomRevision.findFirstOrThrow({where:{productId:product.id,status:'APPROVED'}});
  const customer=await p.customer.findUniqueOrThrow({where:{code:'DEMO-MATERIALS-CUSTOMER'}});const contract=await p.contractReference.findFirstOrThrow({where:{customerId:customer.id,approvedAt:{not:null}}});
  const deadline=new Date(Date.now()+30*86400000).toISOString();const order=(await post(marketing,'/orders',{...action(),reason:undefined,reference:'DEMO-PR-ORDER-'+key(),customerId:customer.id,contractId:contract.id,deliveryDueAt:deadline,requirements:reason,items:[{productId:product.id,unitId:product.unitId,quantity:'1000'}]}).expect(201)).body as {id:string;items:{id:string}[]};
  await post(prod,'/orders/'+order.id+'/accept',{...action(),expectedVersion:0}).expect(200);
  let demand=materialRequestViewSchema.parse((await post(prod,'/materials/requests',{...action(),orderItemId:order.items[0]!.id,bomId:bom.id}).expect(201)).body);const line=demand.lines[0]!;
  const template=await p.productionTemplateVersion.findFirstOrThrow({where:{productId:product.id,status:'APPROVED'}}),final=await p.qCSpecification.findFirstOrThrow({where:{productId:product.id,scope:'FINAL',status:'APPROVED'}});
  demand=materialRequestViewSchema.parse((await post(prod,`/materials/requests/${demand.id}/prepare-batch`,{...action(),templateId:template.id,finalSpecificationId:final.id}).expect(200)).body);
  await http().get('/api/procurement/requests').expect(401);await get(marketing,'/procurement/requests').expect(403);await get(qc,'/procurement/requests').expect(403);
  const supplierInput={...action(),code:'DEMO-PROMPT07-SUPPLIER',name:reason};await post(store,'/procurement/suppliers',supplierInput).expect(403);const supplier=(await post(buyer,'/procurement/suppliers',supplierInput).expect(201)).body as {id:string};await post(buyer,'/procurement/suppliers',supplierInput).expect(201);
  const input=()=>({...action(),supplierId:supplier.id,currency:'ETB',leadTimes:{supplierLeadDays:2,shippingDays:3,customsDays:4,inspectionDays:1},lines:[{materialRequestLineId:line.id,quantity:'10',needAt:deadline,estimatedUnitCost:'2.1',estimatedLandedCost:'25.000001'}]});
  const body=input();for(const who of [prod,store,finance,admin])await post(who,'/procurement/requests',body).expect(403);
  await http().post('/api/procurement/requests').set('Cookie',buyer.cookie).set('Origin',origin).send(body).expect(403);
  await post(buyer,'/procurement/requests',{...body,status:'APPROVED'}).expect(400);await post(buyer,'/procurement/requests',{...body,lines:[{...body.lines[0],quantity:'NaN'}]}).expect(400);await post(buyer,'/procurement/requests',{...body,lines:[{...body.lines[0],estimatedLandedCost:'1'}]}).expect(400);
  const results=await Promise.all([post(buyer,'/procurement/requests',body),post(buyer,'/procurement/requests',body)]);assert.deepEqual(results.map(r=>r.status),[201,201]);let rejected=purchaseDetailSchema.parse(results[0]!.body);assert.equal(rejected.id,results[1]!.body.id);assert.equal(rejected.financial!.total,'25.000001');assert.equal(Date.parse(rejected.lines[0]!.latestOrderAt),Date.parse(deadline)-10*86400000);
  await post(buyer,'/procurement/requests',{...body,reason:'changed retry'}).expect(409);
  await post(buyer,`/procurement/requests/${rejected.id}/authorize-purchase`,{...action(),purchaseReference:'DEMO-PENDING'}).expect(409);await assert.rejects(()=>p.purchaseRequest.update({where:{id:rejected.id},data:{status:'APPROVED'}}));
  for(const who of [buyer,prod,store,admin])await post(who,`/procurement/requests/${rejected.id}/budget-decision`,{...action(),decision:'APPROVED'}).expect(403);
  rejected=purchaseDetailSchema.parse((await post(finance,`/procurement/requests/${rejected.id}/budget-decision`,{...action(),decision:'REJECTED'}).expect(200)).body);assert.equal(rejected.status,'REJECTED');await post(buyer,`/procurement/requests/${rejected.id}/authorize-purchase`,{...action(),purchaseReference:'DEMO-REJECTED'}).expect(409);
  const own=purchaseDetailSchema.parse((await post(dual,'/procurement/requests',input()).expect(201)).body);await post(dual,`/procurement/requests/${own.id}/budget-decision`,{...action(),decision:'APPROVED'}).expect(403);await post(finance,`/procurement/requests/${own.id}/budget-decision`,{...action(),decision:'REJECTED'}).expect(200);
  const created=input();let purchase=purchaseDetailSchema.parse((await post(buyer,'/procurement/requests',created).expect(201)).body);const decision={...action(),decision:'APPROVED'};
  // Database writes cannot manufacture Finance authority or approve a different budget.
  const budget={requestId:purchase.id,attempt:1,decision:'APPROVED' as const,amount:'25.000001',currency:'ETB',reason,idempotencyKey:key()};
  await assert.rejects(()=>p.budgetApproval.create({data:{...budget,reviewerId:buyer.id}}));
  await assert.rejects(()=>p.budgetApproval.create({data:{...budget,reviewerId:finance.id,amount:'1'}}));
  await assert.rejects(()=>p.budgetApproval.create({data:{...budget,reviewerId:finance.id,currency:'USD'}}));
  assert.equal(await p.budgetApproval.count({where:{requestId:purchase.id}}),0);
  await post(buyer,'/procurement/requests',{...input(),lines:[{...created.lines[0]!,quantity:'1250',estimatedLandedCost:'3000'}]}).expect(409);
  await p.$executeRawUnsafe(`CREATE FUNCTION fail_budget_notification() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'DEMO/UNAPPROVED injected budget notification failure'; END $$`);await p.$executeRawUnsafe('CREATE TRIGGER fail_budget_notification BEFORE INSERT ON "Notification" FOR EACH ROW EXECUTE FUNCTION fail_budget_notification()');
  try{await post(finance,`/procurement/requests/${purchase.id}/budget-decision`,decision).expect(500);assert.equal((await p.purchaseRequest.findUniqueOrThrow({where:{id:purchase.id}})).status,'SUBMITTED');assert.equal(await p.budgetApproval.count({where:{requestId:purchase.id}}),0);assert.equal(await p.outboxEvent.count({where:{deduplicationKey:'orders:'+decision.idempotencyKey}}),0);}finally{await p.$executeRawUnsafe('DROP TRIGGER fail_budget_notification ON "Notification"');await p.$executeRawUnsafe('DROP FUNCTION fail_budget_notification()');}
  const otherDecision={...decision,idempotencyKey:key()};const approved=await Promise.all([post(finance,`/procurement/requests/${purchase.id}/budget-decision`,decision),post(finance,`/procurement/requests/${purchase.id}/budget-decision`,otherDecision)]);assert.deepEqual(approved.map(r=>r.status).sort(),[200,409]);await post(finance,`/procurement/requests/${purchase.id}/budget-decision`,approved[0]!.status===200?decision:otherDecision).expect(200);
  purchase=purchaseDetailSchema.parse((await get(finance,'/procurement/requests/'+purchase.id).expect(200)).body);assert.equal(purchase.status,'APPROVED');assert.equal((await p.budgetApproval.findFirstOrThrow({where:{requestId:purchase.id}})).amount.toFixed(),'25.000001');
  const storeView=purchaseDetailSchema.parse((await get(store,'/procurement/requests/'+purchase.id).expect(200)).body);assert.equal(storeView.financial,null);assert.equal(JSON.stringify(storeView).includes('25.000001'),false);
  // Incoming criteria are authored and independently approved through the public APIs.
  const checks=[{code:'DEMO-NUMERIC',kind:'QUANTITATIVE',mandatory:true,methodReference:reason,sampleRule:reason,requiredRole:'QC_TECHNICIAN',lowerLimit:'1',upperLimit:'2',expectedValue:null,unitId:unit.id},{code:'DEMO-IDENTITY',kind:'QUALITATIVE',mandatory:true,methodReference:reason,sampleRule:reason,requiredRole:'QC_TECHNICIAN',lowerLimit:null,upperLimit:null,expectedValue:'DEMO/UNAPPROVED expected',unitId:null}];
  const specInput={...action(),materialId:material.id,code:'DEMO-PROMPT07',demoOnly:false,checks};
  const demo=incomingSpecViewSchema.parse((await post(prod,'/incoming/specifications',{...specInput,...action(),demoOnly:true,code:'DEMO-PROMPT07-UNAPPROVED'}).expect(201)).body);await post(prod,`/incoming/specifications/${demo.id}/submit`,action()).expect(409);
  let spec=incomingSpecViewSchema.parse((await post(prod,'/incoming/specifications',specInput).expect(201)).body);await post(prod,`/incoming/specifications/${spec.id}/submit`,action()).expect(200);await post(admin,`/incoming/specifications/${spec.id}/approve-qa`,{...action(),evidenceReference:reason}).expect(403);await post(prod,`/incoming/specifications/${spec.id}/approve-qa`,{...action(),evidenceReference:reason}).expect(403);await post(qa,`/incoming/specifications/${spec.id}/approve-qa`,{...action(),evidenceReference:reason}).expect(200);spec=incomingSpecViewSchema.parse((await post(prod,`/incoming/specifications/${spec.id}/approve-production`,{...action(),evidenceReference:reason}).expect(200)).body);assert.equal(spec.status,'APPROVED');
  const version2=incomingSpecViewSchema.parse((await post(prod,'/incoming/specifications',{...specInput,...action()}).expect(201)).body);assert.equal(version2.version,2);assert.equal(version2.status,'DRAFT');await assert.rejects(()=>p.qCCheckDefinition.update({where:{id:spec.checks[0]!.id},data:{methodReference:'tamper'}}));
  const receipt=(quantity:string)=>({...action(),purchaseLineId:purchase.lines[0]!.id,quantity,inspectionLocation:'DEMO/UNAPPROVED quarantine',lotReference:'DEMO-P07-LOT-'+key(),receivedAt:new Date(Date.now()-1000).toISOString(),incomingSpecificationId:spec.id});
  await post(store,`/procurement/requests/${purchase.id}/receipts`,receipt('4')).expect(409);await post(store,`/procurement/requests/${rejected.id}/receipts`,receipt('4')).expect(409);
  await post(finance,`/procurement/requests/${purchase.id}/authorize-purchase`,{...action(),purchaseReference:'DEMO-FORBIDDEN'}).expect(403);const auth={...action(),purchaseReference:'DEMO-APPROVED-'+key()};await post(buyer,`/procurement/requests/${purchase.id}/authorize-purchase`,auth).expect(200);await post(buyer,`/procurement/requests/${purchase.id}/authorize-purchase`,auth).expect(200);
  await post(buyer,`/procurement/requests/${purchase.id}/receipts`,receipt('4')).expect(403);await post(store,`/procurement/requests/${purchase.id}/receipts`,{...receipt('4'),incomingSpecificationId:demo.id}).expect(409);
  const first=receipt('4');purchase=purchaseDetailSchema.parse((await post(store,`/procurement/requests/${purchase.id}/receipts`,first).expect(201)).body);await post(store,`/procurement/requests/${purchase.id}/receipts`,first).expect(201);assert.equal(purchase.status,'PARTIALLY_RECEIVED');let bad=incomingLotViewSchema.parse((await get(qc,'/incoming/lots/'+purchase.receipts[0]!.lots[0]!.id).expect(200)).body);assert.equal(bad.status,'QUARANTINED');assert.equal(bad.checks.length,2);await assert.rejects(()=>p.rawMaterialLot.update({where:{id:bad.id},data:{status:'RELEASED'}}));
  const reserve=(lotId:string)=>post(store,`/materials/requests/${demand.id}/reservations`,{...action(),lineId:line.id,lotId,quantity:'1'});
  await reserve(bad.id).expect(409);
  const measure=(lot:typeof bad,numeric:string)=>({...action(),sampleIdentity:reason,instrumentReference:reason,observedAt:new Date().toISOString(),results:lot.checks.map(c=>({checkId:c.id,numericValue:c.kind==='QUANTITATIVE'?numeric:null,qualitativeValue:c.kind==='QUALITATIVE'?'DEMO/UNAPPROVED expected':null,evidence:reason}))});
  assert.equal(bad.inspectionTasks.length,2);assert.equal(bad.acceptedQuantity,'0');
  const physical=(ok=true)=>({...action(),location:'DEMO/UNAPPROVED inspection bay',observedAt:new Date().toISOString(),evidenceReference:reason,packagingIntact:ok,identityMatches:true,noVisibleContamination:true,quantityVerified:true,storageSuitable:true});
  await post(qc,`/incoming/lots/${bad.id}/measurements`,measure(bad,'1.5')).expect(409);
  await post(qc,`/incoming/lots/${bad.id}/physical-inspection`,physical()).expect(403);
  const physicalBad=physical();await post(store,`/incoming/lots/${bad.id}/physical-inspection`,physicalBad).expect(200);await post(store,`/incoming/lots/${bad.id}/physical-inspection`,physicalBad).expect(200);await post(store,`/incoming/lots/${bad.id}/physical-inspection`,physical()).expect(409);
  await post(qc,`/incoming/lots/${bad.id}/review`,action()).expect(409);await p.roleAssignment.create({data:{userId:prod.id,role:'QC_TECHNICIAN',grantedById:prod.id}});for(const who of [prod,store,admin])await post(who,`/incoming/lots/${bad.id}/measurements`,measure(bad,'1.5')).expect(403);
  await post(qc,`/incoming/lots/${bad.id}/measurements`,{...measure(bad,'1.5'),results:[]}).expect(400);await post(qc,`/incoming/lots/${bad.id}/measurements`,{...measure(bad,'1.5'),outcome:'PASS'}).expect(400);
  await post(qc,`/incoming/lots/${bad.id}/measurements`,measure(bad,'9')).expect(201);bad=incomingLotViewSchema.parse((await post(reviewer,`/incoming/lots/${bad.id}/review`,{...action(),acceptedQuantity:'0',rejectedQuantity:'1'}).expect(200)).body);assert.equal(bad.status,'QUARANTINED');assert.equal(bad.attempts[0]!.review!.outcome,'FAIL');assert.equal(bad.attempts[0]!.nonconformities.length,1);await post(qc,`/incoming/lots/${bad.id}/measurements`,measure(bad,'1.5')).expect(409);await post(qc,`/incoming/lots/${bad.id}/review`,action()).expect(409);
  await reserve(bad.id).expect(409);
  const before=materialsOverviewSchema.parse((await get(store,'/materials').expect(200)).body);const totalShortage=(v:typeof before)=>v.shortages.filter(s=>s.material===material.name).reduce((n,s)=>n.plus(s.quantity),new D(0));
  const concurrent=await Promise.all([post(store,`/procurement/requests/${purchase.id}/receipts`,receipt('6')),post(store,`/procurement/requests/${purchase.id}/receipts`,receipt('6'))]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[201,409]);purchase=purchaseDetailSchema.parse(concurrent.find(r=>r.status===201)!.body);assert.equal(purchase.status,'RECEIVED');assert.equal(purchase.lines[0]!.received,'10');
  const goodId=purchase.receipts.flatMap(r=>r.lots).find(l=>l.id!==bad.id)!.id;let good=incomingLotViewSchema.parse((await get(qc,'/incoming/lots/'+goodId).expect(200)).body);await post(store,`/incoming/lots/${good.id}/physical-inspection`,physical()).expect(200);const inspection=measure(good,'1.5');await post(qc,`/incoming/lots/${good.id}/measurements`,inspection).expect(201);await post(qc,`/incoming/lots/${good.id}/measurements`,inspection).expect(201);assert.equal((await get(qc,'/incoming/lots/'+good.id)).body.status,'QUARANTINED');
  await reserve(good.id).expect(409);
  const pending=materialsOverviewSchema.parse((await get(store,'/materials').expect(200)).body);
  assert.equal(totalShortage(pending).toFixed(),totalShortage(before).toFixed(),'Receiving and unreviewed passing measurements cannot resolve a usable-stock shortage');
  await post(qc,`/incoming/lots/${good.id}/review`,{...action(),acceptedQuantity:'3',rejectedQuantity:'1'}).expect(403);
  await post(reviewer,`/incoming/lots/${good.id}/review`,{...action(),acceptedQuantity:'7',rejectedQuantity:'0'}).expect(409);
  const review={...action(),acceptedQuantity:'3',rejectedQuantity:'1'};good=incomingLotViewSchema.parse((await post(reviewer,`/incoming/lots/${good.id}/review`,review).expect(200)).body);await post(reviewer,`/incoming/lots/${good.id}/review`,review).expect(200);assert.equal(good.status,'RELEASED');assert.equal(good.specificationId,spec.id);const after=materialsOverviewSchema.parse((await get(store,'/materials').expect(200)).body);assert.equal(totalShortage(before).minus(totalShortage(after)).toFixed(),'3');
  assert.equal(good.acceptedQuantity,'3');assert.equal(good.rejectedQuantity,'1');assert.equal(good.heldQuantity,'2');
  await assert.rejects(()=>p.rawMaterialLot.update({where:{id:good.id},data:{acceptedQuantity:'6'}}));
  await assert.rejects(()=>p.incomingInspectionTask.update({where:{lotId_kind:{lotId:good.id,kind:'PHYSICAL'}},data:{reason:'tamper'}}));
  await post(store,`/materials/requests/${demand.id}/reservations`,{...action(),lineId:line.id,lotId:good.id,quantity:'4'}).expect(409);
  const competing=await Promise.all([post(store,`/materials/requests/${demand.id}/reservations`,{...action(),lineId:line.id,lotId:good.id,quantity:'2'}),post(store,`/materials/requests/${demand.id}/reservations`,{...action(),lineId:line.id,lotId:good.id,quantity:'2'})]);assert.deepEqual(competing.map(r=>r.status).sort(),[201,409]);
  demand=materialRequestViewSchema.parse(competing.find(r=>r.status===201)!.body);await post(store,`/materials/reservations/${demand.reservations[0]!.id}/issue`,action()).expect(200);
  demand=materialRequestViewSchema.parse((await post(store,`/materials/requests/${demand.id}/reservations`,{...action(),lineId:line.id,lotId:good.id,quantity:'1'}).expect(201)).body);const last=demand.reservations.find(r=>r.status==='ACTIVE')!;await post(store,`/materials/reservations/${last.id}/issue`,action()).expect(200);assert.equal((await p.rawMaterialLot.findUniqueOrThrow({where:{id:good.id}})).onHandQuantity.toFixed(),'3');assert.equal(await p.rawStockMovement.count({where:{lotId:good.id,kind:'RECEIPT'}}),1);
  await reserve(good.id).expect(409);
  await assert.rejects(()=>p.purchaseRequestLine.update({where:{id:purchase.lines[0]!.id},data:{estimatedLandedCost:'999'}}));await assert.rejects(()=>p.budgetApproval.deleteMany({where:{requestId:purchase.id}}));await assert.rejects(()=>p.qCResult.deleteMany({where:{attemptId:good.attempts[0]!.id}}));
  // A failed physical examination cannot be bypassed by a passing laboratory payload.
  let physicalPurchase=purchaseDetailSchema.parse((await post(buyer,'/procurement/requests',input()).expect(201)).body);
  await post(finance,`/procurement/requests/${physicalPurchase.id}/budget-decision`,{...action(),decision:'APPROVED'}).expect(200);
  await post(buyer,`/procurement/requests/${physicalPurchase.id}/authorize-purchase`,{...action(),purchaseReference:'DEMO-PHYSICAL-'+key()}).expect(200);
  physicalPurchase=purchaseDetailSchema.parse((await post(store,`/procurement/requests/${physicalPurchase.id}/receipts`,{...receipt('1'),purchaseLineId:physicalPurchase.lines[0]!.id}).expect(201)).body);
  const failedPhysicalId=physicalPurchase.receipts[0]!.lots[0]!.id;const failedPhysical=physical(false);
  const failedView=incomingLotViewSchema.parse((await post(store,`/incoming/lots/${failedPhysicalId}/physical-inspection`,failedPhysical).expect(200)).body);
  assert.equal(failedView.inspectionTasks.find(t=>t.kind==='PHYSICAL')!.outcome,'FAIL');assert.equal(failedView.acceptedQuantity,'0');
  await post(qc,`/incoming/lots/${failedPhysicalId}/measurements`,measure(failedView,'1.5')).expect(409);await reserve(failedPhysicalId).expect(409);
  const physicalEvent=await p.outboxEvent.findUniqueOrThrow({where:{deduplicationKey:'orders:'+failedPhysical.idempotencyKey}});assert.equal(physicalEvent.eventType,'INCOMING_PHYSICAL_FAILED');assert.ok(await p.notification.count({where:{eventId:physicalEvent.id,recipientId:qa.id}}));
  const event=await p.outboxEvent.findUniqueOrThrow({where:{deduplicationKey:'orders:'+review.idempotencyKey}});assert.equal(event.eventType,'INCOMING_QC_PASSED');assert.ok(await p.notification.count({where:{eventId:event.id,recipientId:store.id}}));await app.get(OrderNotifications).retryOnce();
 }finally{await app.close();}
}
