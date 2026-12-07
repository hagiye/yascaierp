import { ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { CostingCommand,SessionUser } from '@yascai/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { D,exact,openDate } from './rules.js';
type Tx=Prisma.TransactionClient;
export function apportioned(total:string,quantity:string,denominator:string,precision:number){
 if(!D(denominator).gt(0)||!D(quantity).gt(0)||D(quantity).gt(denominator))throw new ConflictException('Invalid costing quantity');
 return D(total).times(quantity).div(denominator).toDecimalPlaces(precision);
}
export async function costCommand(tx:Tx,actor:SessionUser,c:CostingCommand){
 const settings=await tx.accountingSettings.findUniqueOrThrow({where:{id:'primary'}});openDate(c.date,settings.lockedThrough);
 const target=await tx.ledgerAccount.findUniqueOrThrow({where:{code:c.targetAccount}});
 if(target.kind!==(c.operation==='scrap'?'EXPENSE':'ASSET'))throw new ConflictException('Cost target requires an asset account (expense for scrap)');
 let lotId:string|undefined,batchId:string|undefined,sourceLineId:string|undefined,movementId:string|undefined,quantity:Prisma.Decimal|undefined;
 let category:string,amount=D(0),creditAccount:string|undefined;
 if(c.operation==='allocate'){
  ({lotId,batchId,sourceLineId}=c);category=c.category;amount=exact(c.amount,settings.precision);
  const source=await tx.ledgerLine.findUniqueOrThrow({where:{id:c.sourceLineId},include:{entry:true,account:true}});
  if(source.entry.date>c.date||!source.debit.gt(0)||!['ASSET','EXPENSE','CLEARING'].includes(source.account.kind)||await tx.ledgerEntry.count({where:{reversalOf:source.entryId}}))throw new ConflictException('Unreversed posted debit source required');
  if(source.entry.sourceType==='COST')throw new ConflictException('Cost postings cannot be reused as source costs');
  const allocated=await tx.costRecord.aggregate({where:{sourceLineId},_sum:{amount:true}});
  if(amount.plus(allocated._sum.amount??0).gt(source.debit))throw new ConflictException('Cost exceeds unallocated source debit');
  creditAccount=source.accountCode;
  if(lotId){
   const lot=await tx.rawMaterialLot.findUniqueOrThrow({where:{id:lotId}});
   if(lot.createdAt.toISOString().slice(0,10)>c.date)throw new ConflictException('Cost date precedes receipt');
   if(await tx.costRecord.count({where:{lotId,category:'ISSUE'}}))throw new ConflictException('Landed costs freeze after first costed issue');
   quantity=lot.receivedQuantity;
   const existing=await tx.costRecord.findFirst({where:{lotId}});if(existing&&existing.accountCode!==target.code)throw new ConflictException('Lot valuation account is fixed');
  }
 }else if(c.operation==='issue'){
  const movement=await tx.rawStockMovement.findUniqueOrThrow({where:{id:c.movementId},include:{lot:true}});
  if(movement.kind!=='ISSUE'||!movement.batchId||!movement.quantityDelta.lt(0)||movement.createdAt.toISOString().slice(0,10)>c.date)throw new ConflictException('Actual issued movement required');
  if(await tx.costRecord.count({where:{movementId:movement.id}}))throw new ConflictException('Movement already costed');
  lotId=movement.lotId;batchId=movement.batchId;movementId=movement.id;category='ISSUE';quantity=movement.quantityDelta.negated();
  const landed=await tx.costRecord.findMany({where:{lotId,category:{in:['MATERIAL','FREIGHT','DUTY']}}});
  if(!landed.some(v=>v.category==='MATERIAL'))throw new ConflictException('Actual material cost is missing');
  if(landed.some(v=>v.date>c.date))throw new ConflictException('Issue cost date precedes landed costs');
  creditAccount=landed[0]!.accountCode;
  const total=landed.reduce((s,r)=>s.plus(r.amount),D(0));
  const used=await tx.costRecord.aggregate({where:{lotId,category:'ISSUE'},_sum:{amount:true,quantity:true}});
  const remaining=movement.lot.receivedQuantity.minus(used._sum.quantity??0);
  // Allocate the residual on the last issue, preserving exact currency totals.
  amount=quantity.eq(remaining)?total.minus(used._sum.amount??0):apportioned(total.toString(),quantity.toString(),movement.lot.receivedQuantity.toString(),settings.precision);
  if(quantity.gt(remaining)||amount.gt(total.minus(used._sum.amount??0)))throw new ConflictException('Issue exceeds remaining lot valuation');
 }else{
  batchId=c.batchId;category=c.operation==='scrap'?'SCRAP':'OUTPUT';
 }
 if(batchId){
  const batch=await tx.productionBatch.findUniqueOrThrow({where:{id:batchId}});
  if(await tx.costRecord.count({where:{batchId,category:'OUTPUT'}}))throw new ConflictException('Batch costing is closed');
  const costs=await tx.costRecord.findMany({where:{batchId}});
  if(costs.some(v=>v.date>c.date))throw new ConflictException('Cost date precedes existing batch costs');
  const wip=costs.filter(v=>['ISSUE','LABOR','OVERHEAD'].includes(v.category));
  if(wip.some(v=>v.accountCode!==(c.operation==='scrap'||c.operation==='complete'?wip[0]?.accountCode:target.code)))throw new ConflictException('Batch WIP account must be consistent');
  if(c.operation==='scrap'||c.operation==='complete'){
   creditAccount=wip[0]?.accountCode;if(!creditAccount)throw new ConflictException('No costed WIP');
   const balance=wip.reduce((s,r)=>s.plus(r.amount),D(0)).minus(costs.filter(v=>v.category==='SCRAP').reduce((s,r)=>s.plus(r.amount),D(0)));
   amount=c.operation==='scrap'?exact(c.amount,settings.precision):balance;
   if(amount.gt(balance))throw new ConflictException('Scrap exceeds WIP');
   if(c.operation==='complete'){
    if(batch.status!=='RELEASED')throw new ConflictException('QA-released batch required for output valuation');
    const issues=await tx.rawStockMovement.findMany({where:{batchId,kind:'ISSUE'}});
    if(!issues.length||issues.some(m=>!costs.some(r=>r.movementId===m.id)))throw new ConflictException('Every actual material issue must be costed');
    const lots=await tx.finishedGoodsLot.findMany({where:{batchId}});
    quantity=lots.reduce((s,l)=>s.plus(l.quantity),D(0));
    if(!quantity.gt(0)||!batch.finishedQuantity?.eq(quantity))throw new ConflictException('Finished output quantity does not reconcile');
   }
  }
 }
 if(!amount.gt(0))throw new ConflictException('Positive attributable cost required');
 const id=randomUUID();let entryId:string|undefined;
 if(creditAccount!==target.code){
  const entry=await tx.ledgerEntry.create({data:{reference:'COST/'+id,date:c.date,sourceType:'COST',sourceId:id,actorId:actor.id,reason:c.reason,lines:{create:[{accountCode:target.code,debit:amount,credit:'0'},{accountCode:creditAccount!,debit:'0',credit:amount}]}}});entryId=entry.id;
 }else if(c.operation!=='allocate')throw new ConflictException('Source and target accounts must differ');
 return tx.costRecord.create({data:{id,category,date:c.date,reason:c.reason,actorId:actor.id,lotId,batchId,sourceLineId,movementId,quantity,amount,accountCode:target.code,entryId}});
}
