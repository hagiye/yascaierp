import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AccountingService } from '../src/accounting/accounting.service.js';
import { D } from '../src/accounting/rules.js';
import type { DatabaseService } from '../src/database.service.js';
import type { AccountingCommand,SessionUser } from '@yascai/shared';

function fixture(){
 const purchase={id:'purchase',supplierId:'supplier',purchaseReference:'DEMO/UNAPPROVED PO',acknowledgementReference:'DEMO ACK',currency:'USD',status:'PARTIALLY_RECEIVED',budgetApproval_request:[{decision:'APPROVED'}],purchaseRequestLine_request:[{id:'line',estimatedUnitCost:D('2'),quantity:D('10'),goodsReceiptLine_purchaseLine:[{quantity:D('5'),receipt:{receivedAt:new Date('2026-01-01T10:00Z')}}]}]};
 const prior:{lines:{purchaseLineId:string;quantity:string}[]}[]=[];
 let writes=0;
 const tx={$queryRaw:async()=>[],accountingCommand:{findUnique:async()=>null,create:async()=>({})},accountingSettings:{findUnique:async()=>({currency:'USD',precision:2,lockedThrough:null})},supplier:{findUnique:async()=>({active:true})},purchaseRequest:{findUnique:async()=>purchase},ledgerAccount:{findUnique:async()=>({kind:'EXPENSE'})},accountingDocument:{findMany:async()=>prior,create:async({data}:{data:object})=>{writes++;return {id:'bill',...data};},findUnique:async()=>({id:'bill',kind:'BILL',status:'POSTED',date:'2026-01-01',purchaseMatched:false,payments:[]})},auditEntry:{create:async()=>({})},outboxEvent:{create:async()=>({})}};
 const service=new AccountingService({client:{$transaction:async(run:(v:typeof tx)=>unknown)=>run(tx)}} as unknown as DatabaseService);
 const actor={id:'actor',permissions:['accounting.write']} as SessionUser;
 const line=(quantity:string)=>({description:'DEMO/UNAPPROVED',accountCode:'EXP',amount:D(quantity).times(2).toString(),taxAmount:'0',purchaseLineId:'line',quantity,unitPrice:'2'});
 const bill=(lines=[line('5')]):AccountingCommand=>({action:'document',kind:'BILL',reference:'DEMO bill',supplierId:'supplier',purchaseId:'purchase',externalReference:'DEMO supplier invoice',date:'2026-01-01',dueDate:'2026-01-31',reason:'DEMO/UNAPPROVED',lines});
 return {purchase,prior,line,bill,writes:()=>writes,run:(c:AccountingCommand)=>service.execute(actor,'demo-key',c)};
}

test('matching permits exact received quantity split across repeated PO lines',async()=>{
 const f=fixture();const result=await f.run(f.bill([f.line('2'),f.line('3')]));
 assert.equal((result as {purchaseMatched:boolean}).purchaseMatched,true);assert.equal(f.writes(),1);
});
test('repeated lines cannot jointly exceed received quantity',async()=>{
 const f=fixture();await assert.rejects(()=>f.run(f.bill([f.line('3'),f.line('3')])),/goods receipt quantity/);assert.equal(f.writes(),0);
});
test('existing draft or posted bills consume matched quantity',async()=>{
 const f=fixture();f.prior.push({lines:[{purchaseLineId:'line',quantity:'4'}]});
 await assert.rejects(()=>f.run(f.bill([f.line('2')])),/goods receipt quantity/);assert.equal(f.writes(),0);
});
test('backdated bill cannot consume receipts recorded after its date',async()=>{
 const f=fixture();f.purchase.purchaseRequestLine_request[0]!.goodsReceiptLine_purchaseLine.push({quantity:D('5'),receipt:{receivedAt:new Date('2026-01-10T10:00Z')}});
 await assert.rejects(()=>f.run(f.bill([f.line('6')])),/goods receipt quantity/);assert.equal(f.writes(),0);
});
test('matching rejects missing acknowledgement, rejected Finance budget, wrong price and wrong PO line',async()=>{
 for(const kind of ['ack','budget','price','line']){
  const f=fixture();const bill=f.bill();
  if(kind==='ack')f.purchase.acknowledgementReference='';
  if(kind==='budget')f.purchase.budgetApproval_request=[];
  if(bill.action==='document'){if(kind==='price')bill.lines[0]!.unitPrice='3';if(kind==='line')bill.lines[0]!.purchaseLineId='other';}
  await assert.rejects(()=>f.run(bill));assert.equal(f.writes(),0);
 }
});
test('unmatched supplier bill cannot be paid through direct service calls',async()=>{
 const f=fixture();await assert.rejects(()=>f.run({action:'payment',documentId:'bill',reference:'DEMO',date:'2026-01-02',amount:'1',bankAccount:'BANK',clearingAccount:'CLEAR',reason:'DEMO/UNAPPROVED'}),/Unmatched supplier bill/);
});
