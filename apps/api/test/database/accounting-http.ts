import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { AuthModule } from '../../src/auth/auth.module.js';
import { tokenHash } from '../../src/auth/password.js';
import { validateEnvironment } from '../../src/config.js';
import { AccountingModule } from '../../src/accounting/accounting.module.js';
export async function verifyAccountingHttp(databaseUrl:string,prisma:PrismaClient){
 const origin='http://127.0.0.1:5173';class TestModule{}
 Module({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true,validate:env=>validateEnvironment({...env,NODE_ENV:'test',DATABASE_URL:databaseUrl,WEB_ORIGIN:origin})}),AuthModule,AccountingModule]})(TestModule);
 const app=await NestFactory.create(TestModule,{logger:false});app.setGlobalPrefix('api');await app.init();
 try{
  const actor=async(role:'FINANCE'|'ADMIN'|'PRODUCTION')=>{const u=await prisma.user.create({data:{email:randomUUID()+'@accounting-demo.invalid',displayName:'DEMO/UNAPPROVED accounting',active:true,developmentOnly:true}});await prisma.roleAssignment.create({data:{userId:u.id,role,grantedById:u.id}});const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await prisma.authSession.create({data:{userId:u.id,tokenHash:tokenHash(token),csrfToken:csrf,expiresAt:new Date(Date.now()+3600000)}});return {cookie:'yascai_session='+token,csrf};};
  const finance=await actor('FINANCE'),admin=await actor('ADMIN'),production=await actor('PRODUCTION');
  const http=()=>request(app.getHttpServer());
  const post=(command:object,key=randomUUID(),who=finance)=>http().post('/api/accounting/commands').set('Cookie',who.cookie).set('Origin',origin).set('X-CSRF-Token',who.csrf).send({key,command});
  const get=()=>http().get('/api/accounting').set('Cookie',finance.cookie);
  await http().get('/api/accounting').expect(401);await http().get('/api/accounting').set('Cookie',production.cookie).expect(403);
  const setup={action:'setup',companyName:'DEMO/UNAPPROVED test company',currency:'USD',precision:2};await post(setup,randomUUID(),admin).expect(403);await post(setup).expect(201);
  for(const [code,kind] of [['AR','RECEIVABLE'],['AP','PAYABLE'],['REV','REVENUE'],['EXP','EXPENSE'],['BANK','BANK'],['CLEAR','CLEARING'],['TAX','TAX']])await post({action:'account',code,name:'DEMO/UNAPPROVED '+code,kind}).expect(201);
  const customer=await prisma.customer.create({data:{code:randomUUID(),name:'DEMO/UNAPPROVED customer'}}),supplier=await prisma.supplier.create({data:{code:randomUUID(),name:'DEMO/UNAPPROVED supplier'}});
  const reason='DEMO/UNAPPROVED accounting fixture';
  const invoice={action:'document',reference:'DEMO-INV',kind:'INVOICE',customerId:customer.id,date:'2026-01-01',dueDate:'2026-01-31',reason,lines:[{description:'DEMO sale',accountCode:'REV',amount:'100',taxAccountCode:'TAX',taxAmount:'10'}]};
  const key=randomUUID();const created=await post(invoice,key).expect(201);const id=created.body.id as string;assert.equal((await post(invoice,key).expect(201)).body.id,id);
  await post({...invoice,reference:'DIFFERENT'},key).expect(409);
  await post({action:'post',id,controlAccount:'AR',reason}).expect(201);
  await post({action:'post',id,controlAccount:'AR',reason}).expect(409);
  const pay={action:'payment',reference:'DEMO-PAY',documentId:id,date:'2026-01-02',amount:'60',bankAccount:'BANK',clearingAccount:'CLEAR',reason};
  const attempts=await Promise.all([post(pay),post({...pay,reference:'DEMO-PAY-2'})]);assert.deepEqual(attempts.map(r=>r.status).sort(),[201,409]);
  const payment=attempts.find(r=>r.status===201)!.body as {id:string};
  const snapshot=(await get().expect(200)).body;assert.equal(snapshot.documents[0].outstanding,'50');
  await post({action:'close',through:'2026-01-02',reason}).expect(409);
  const bank=await post({action:'statement',reference:'DEMO-BANK',date:'2026-01-02',bankAccount:'BANK',amount:'60',description:'DEMO statement',reason}).expect(201);
  await post({action:'reconcile',statementId:bank.body.id,paymentId:payment.id,reason}).expect(201);
  await post({action:'reconcile',statementId:bank.body.id,paymentId:payment.id,reason}).expect(409);
  const rest=await post({...pay,reference:'DEMO-REST',amount:'50'}).expect(201);
  assert.equal((await get()).body.documents[0].settlement,'IN_PAYMENT');
  const restBank=await post({action:'statement',reference:'DEMO-BANK-REST',date:'2026-01-02',bankAccount:'BANK',amount:'50',description:'DEMO statement',reason}).expect(201);
  await post({action:'reconcile',statementId:restBank.body.id,paymentId:rest.body.id,reason}).expect(201);
  assert.equal((await get()).body.documents[0].settlement,'PAID');
  const bill=await post({action:'document',reference:'DEMO-BILL',externalReference:'SUP-1',supplierId:supplier.id,kind:'BILL',date:'2026-01-01',dueDate:'2026-02-01',reason,lines:[{description:'DEMO expense',accountCode:'EXP',amount:'20',taxAmount:'0'}]}).expect(201);
  await post({action:'post',id:bill.body.id,controlAccount:'AP',reason}).expect(409);
  await post({action:'cancel',id:bill.body.id,reason}).expect(201);
  const journal=await post({action:'journal',reference:'DEMO-REVERSIBLE',date:'2026-01-01',reason,lines:[{accountCode:'EXP',debit:'20',credit:'0'},{accountCode:'BANK',debit:'0',credit:'20'}]}).expect(201);
  const entry=await prisma.ledgerEntry.findUniqueOrThrow({where:{id:journal.body.id}});
  await post({action:'reverse',id:entry.id,date:'2026-01-02',reason}).expect(201);
  await post({action:'reverse',id:entry.id,date:'2026-01-02',reason}).expect(409);
  await assert.rejects(()=>prisma.ledgerEntry.delete({where:{id:entry.id}}));
  await assert.rejects(()=>prisma.ledgerEntry.create({data:{reference:'DEMO-UNBALANCED',date:'2026-01-01',sourceType:'JOURNAL',sourceId:randomUUID(),reason,actorId:randomUUID(),lines:{create:[{accountCode:'BANK',debit:'1',credit:'0'}]}}}));
  await post({action:'close',through:'2026-01-02',reason}).expect(201);
  await post({action:'journal',reference:'DEMO-BACKDATED',date:'2026-01-02',reason,lines:[{accountCode:'BANK',debit:'1',credit:'0'},{accountCode:'REV',debit:'0',credit:'1'}]}).expect(409);
  const final=(await get()).body;assert.equal(final.settings.lockedThrough,'2026-01-02');assert.ok(await prisma.auditEntry.count({where:{entityType:'Accounting'}}));assert.ok(await prisma.outboxEvent.count({where:{eventType:'ACCOUNTING_CHANGED'}}));
 }finally{await app.close();}
}
