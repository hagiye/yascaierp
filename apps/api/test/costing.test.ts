import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costCommand,apportioned } from '../src/accounting/costing.js';
import { D } from '../src/accounting/rules.js';
import { costingCommandSchema,type SessionUser } from '@yascai/shared';
import type { Prisma } from '../src/generated/prisma/client.js';
const actor={id:'00000000-0000-4000-8000-000000000001'} as SessionUser;
const id='00000000-0000-4000-8000-000000000002';
const common={date:'2026-01-01',reason:'DEMO/UNAPPROVED costing test',targetAccount:'WIP'};
function fixture(){
 const records:Record<string,unknown>[]=[];const entries:Record<string,unknown>[]=[];
 const tx={accountingSettings:{findUniqueOrThrow:async()=>({precision:2,lockedThrough:null})},ledgerAccount:{findUniqueOrThrow:async()=>({code:'WIP',kind:'ASSET'})},ledgerLine:{findUniqueOrThrow:async()=>({entryId:id,accountCode:'EXPENSE',debit:D('100'),entry:{date:'2025-12-31',sourceType:'DOCUMENT'},account:{kind:'EXPENSE'}})},ledgerEntry:{count:async()=>0,create:async({data}:{data:Record<string,unknown>})=>{entries.push(data);return {id};}},productionBatch:{findUniqueOrThrow:async()=>({status:'IN_PROGRESS',finishedQuantity:null})},costRecord:{count:async()=>0,aggregate:async()=>({_sum:{amount:D('80')}}),findMany:async()=>[],create:async({data}:{data:Record<string,unknown>})=>{records.push(data);return data;}}};
 return {tx,records,entries,cast:()=>tx as unknown as Prisma.TransactionClient};
}
test('actual lot allocation uses Decimal and validates quantities',()=>{
 assert.equal(apportioned('0.30','1','3',2).toString(),'0.1');
 assert.equal(apportioned('100','1','3',2).toString(),'33.33');
 assert.throws(()=>apportioned('100','4','3',2));assert.throws(()=>apportioned('100','1','0',2));
});
test('source allocation cannot exceed its remaining posted debit',async()=>{
 const f=fixture();await assert.rejects(()=>costCommand(f.cast(),actor,{...common,operation:'allocate',category:'LABOR',batchId:id,sourceLineId:id,amount:'20.01'}),/unallocated/);
 assert.equal(f.records.length,0);assert.equal(f.entries.length,0);
});
test('labor capitalization reclassifies posted debit into WIP once with linked evidence',async()=>{
 const f=fixture();await costCommand(f.cast(),actor,{...common,operation:'allocate',category:'LABOR',batchId:id,sourceLineId:id,amount:'20'});
 assert.equal(f.records.length,1);assert.equal(f.records[0]!.sourceLineId,id);assert.equal(f.records[0]!.entryId,id);
 const lines=(f.entries[0]!.lines as {create:{accountCode:string;debit:unknown;credit:unknown}[]}).create;
 assert.equal(lines[0]!.accountCode,'WIP');assert.equal(String(lines[0]!.debit),'20');assert.equal(lines[1]!.accountCode,'EXPENSE');assert.equal(String(lines[1]!.credit),'20');
});
test('costing cannot close an unreleased batch or reopen a closed one',async()=>{
 const f=fixture();f.tx.costRecord.findMany=async()=>[{category:'ISSUE',amount:D('100'),accountCode:'WIP'}] as never;
 await assert.rejects(()=>costCommand(f.cast(),actor,{...common,operation:'complete',batchId:id,targetAccount:'FG'}),/QA-released/);
 f.tx.costRecord.count=async()=>1;
 await assert.rejects(()=>costCommand(f.cast(),actor,{...common,operation:'allocate',category:'LABOR',batchId:id,sourceLineId:id,amount:'10'}),/closed/);
 assert.equal(f.entries.length,0);
});
test('locked periods, reversed source costs and scrap above WIP are rejected',async()=>{
 const f=fixture();f.tx.accountingSettings.findUniqueOrThrow=async()=>({precision:2,lockedThrough:'2026-01-01'}) as never;
 await assert.rejects(()=>costCommand(f.cast(),actor,{...common,operation:'complete',batchId:id}),/locked/);
 const g=fixture();g.tx.ledgerEntry.count=async()=>1;
 await assert.rejects(()=>costCommand(g.cast(),actor,{...common,operation:'allocate',category:'LABOR',batchId:id,sourceLineId:id,amount:'10'}),/Unreversed/);
 const h=fixture();h.tx.ledgerAccount.findUniqueOrThrow=async()=>({code:'SCRAP',kind:'EXPENSE'});
 h.tx.costRecord.findMany=async()=>[{category:'ISSUE',amount:D('10'),accountCode:'WIP'}] as never;
 await assert.rejects(()=>costCommand(h.cast(),actor,{...common,targetAccount:'SCRAP',operation:'scrap',batchId:id,amount:'11'}),/exceeds WIP/);
});
test('boundary rejects floating numbers, missing costing subjects and unexpected fields',()=>{
 assert.equal(costingCommandSchema.safeParse({...common,operation:'allocate',category:'MATERIAL',batchId:id,sourceLineId:id,amount:'10'}).success,false);
 assert.equal(costingCommandSchema.safeParse({...common,operation:'scrap',batchId:id,amount:1.1}).success,false);
 assert.equal(costingCommandSchema.safeParse({...common,operation:'complete',batchId:id,force:true}).success,false);
});
test('batch postings cannot precede existing costs',async()=>{
 const f=fixture();
 f.tx.costRecord.findMany=async()=>[{category:'ISSUE',amount:D('100'),accountCode:'WIP',date:'2026-01-02'}] as never;
 await assert.rejects(()=>costCommand(f.cast(),actor,{...common,operation:'complete',batchId:id,targetAccount:'FG'}),/precedes existing batch costs/);
 assert.equal(f.entries.length,0);
});

test('material issue valuation cannot precede its landed cost evidence',async()=>{
 const f=fixture();
 const tx={...f.tx,
  rawStockMovement:{findUniqueOrThrow:async()=>({id,kind:'ISSUE',batchId:id,lotId:id,quantityDelta:D('-1'),createdAt:new Date('2025-12-31'),lot:{receivedQuantity:D('3')}})},
  costRecord:{...f.tx.costRecord,findMany:async()=>[{category:'MATERIAL',amount:D('100'),date:'2026-01-02',accountCode:'RAW'}]},
 };
 await assert.rejects(()=>costCommand(tx as unknown as Prisma.TransactionClient,actor,{...common,operation:'issue',movementId:id}),/precedes landed costs/);
 assert.equal(f.entries.length,0);assert.equal(f.records.length,0);
});
