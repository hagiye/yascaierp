import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { createHash,randomUUID } from 'node:crypto';
import { accountingSnapshotSchema,type AccountingCommand,type SessionUser } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { D,exact,openDate,balanced,paymentLimit } from './rules.js';
type Tx=Prisma.TransactionClient;
const json=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
@Injectable()
export class AccountingService {
 constructor(@Inject(DatabaseService) private readonly db:DatabaseService){}
 async costing(){return this.db.client.$transaction(async tx=>{const [records,lots,batches,lines,issues]=await Promise.all([tx.costRecord.findMany({orderBy:{createdAt:'asc'}}),tx.rawMaterialLot.findMany({select:{id:true,reference:true,receivedQuantity:true,onHandQuantity:true}}),tx.productionBatch.findMany({include:{unit:true}}),tx.ledgerLine.findMany({where:{debit:{gt:0}},include:{entry:true}}),tx.rawStockMovement.findMany({where:{kind:'ISSUE'},select:{id:true,reference:true,batchId:true,lotId:true,quantityDelta:true}})]);return json({records,lots,issues,batches:batches.map(b=>({id:b.id,reference:b.reference,unit:b.unit.code,status:b.status})),sources:lines.filter(l=>l.entry.sourceType!=='COST').map(l=>({id:l.id,reference:l.entry.reference,account:l.accountCode,amount:l.debit})),summaries:batches.map(b=>{const rows=records.filter(r=>r.batchId===b.id);const input=rows.filter(r=>['ISSUE','LABOR','OVERHEAD'].includes(r.category)).reduce((s,r)=>s.plus(r.amount),D(0));const scrap=rows.filter(r=>r.category==='SCRAP').reduce((s,r)=>s.plus(r.amount),D(0));const output=rows.find(r=>r.category==='OUTPUT');return {batchId:b.id,reference:b.reference,unit:b.unit.code,input:input.toString(),scrap:scrap.toString(),wip:input.minus(scrap).minus(output?.amount??0).toString(),output:output?.amount.toString()??null,costPerUnit:output?.quantity?.gt(0)?output.amount.div(output.quantity).toFixed(6):null};})});},{isolationLevel:'RepeatableRead'});}
 async snapshot(){return this.db.client.$transaction(async tx=>{
  const [settings,accounts,documents,payments,statements,entries,customers,suppliers]=await Promise.all([
   tx.accountingSettings.findUnique({where:{id:'primary'}}),tx.ledgerAccount.findMany({orderBy:{code:'asc'}}),
   tx.accountingDocument.findMany({include:{payments:{include:{statement:true}},customer:true,supplier:true},orderBy:{createdAt:'desc'}}),
   tx.accountingPayment.findMany({include:{statement:true},orderBy:{date:'desc'}}),tx.accountingBankLine.findMany({orderBy:{date:'desc'}}),
   tx.ledgerEntry.findMany({include:{lines:true},orderBy:[{date:'desc'},{createdAt:'desc'}]}),
   tx.customer.findMany({where:{active:true},select:{id:true,name:true}}),tx.supplier.findMany({where:{active:true},select:{id:true,name:true}})]);
  return accountingSnapshotSchema.parse(json({settings,accounts,customers,suppliers,documents:documents.map(d=>{const paid=d.payments.reduce((s,p)=>s.plus(p.amount),D(0));return {...d,paid:paid.toString(),outstanding:['REVERSED','CANCELLED'].includes(d.status)?'0':d.total.minus(paid).toString(),party:d.customer?.name??d.supplier?.name??'',settlement:d.status!=='POSTED'?d.status:paid.eq(0)?'UNPAID':paid.lt(d.total)?'PARTIAL':d.payments.some(p=>!p.statement)?'IN_PAYMENT':'PAID'};}),payments:payments.map(p=>({...p,reconciled:!!p.statement})),statements,entries,trialBalance:accounts.map(a=>{const lines=entries.flatMap(e=>e.lines).filter(l=>l.accountCode===a.code);const debit=lines.reduce((s,l)=>s.plus(l.debit),D(0));const credit=lines.reduce((s,l)=>s.plus(l.credit),D(0));return {...a,debit:debit.toString(),credit:credit.toString(),balance:debit.minus(credit).toString()};})}));
 },{isolationLevel:'RepeatableRead'});}
 async execute(actor:SessionUser,key:string,c:AccountingCommand){
  if(!actor.permissions.includes(c.action==='close'?'accounting.close':'accounting.write'))throw new ForbiddenException('Accounting action denied');
  const hash=createHash('sha256').update(JSON.stringify({actor:actor.id,command:c})).digest('hex');
  try{return await this.db.client.$transaction(async tx=>{
   // All accounting mutations and closing share a lock: no posting/close or settlement race.
   await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('yascai-accounting',0))::text`;
   const old=await tx.accountingCommand.findUnique({where:{key}});if(old){if(old.hash!==hash)throw new ConflictException('Request key has different content or actor');return old.result;}
   const result=await this.apply(tx,actor,c);const entityId=typeof result.id==='string'&&/^[0-9a-f-]{36}$/.test(result.id)?result.id:randomUUID();
   await tx.auditEntry.create({data:{actorId:actor.id,action:'ACCOUNTING_'+c.action.toUpperCase(),entityType:'Accounting',entityId,priorState:json(result.prior??null),currentState:json(result),reason:'reason' in c?c.reason:'Accounting configuration created'}});
   await tx.outboxEvent.create({data:{eventType:'ACCOUNTING_CHANGED',entityType:'Accounting',entityId,actorId:actor.id,deduplicationKey:'accounting:'+key,payload:{reference:'reference' in c?c.reference:c.action,link:'/accounting',message:'reason' in c?c.reason:'Accounting configuration created'}}});
   await tx.accountingCommand.create({data:{key,hash,result:json(result)}});return json(result);
  },{timeout:15000});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2003','P2034'].includes(e.code))throw new ConflictException('Duplicate reference, invalid linked record or concurrent change');throw e;}
 }
 private async account(tx:Tx,code:string,kinds:string[]){const a=await tx.ledgerAccount.findUnique({where:{code}});if(!a||!kinds.includes(a.kind))throw new BadRequestException('Invalid account type: '+code);return a;}
 private async entry(tx:Tx,actor:SessionUser,input:{reference:string;date:string;sourceType:string;sourceId:string;reason:string;reversalOf?:string},lines:{accountCode:string;debit:string;credit:string}[]){
  const s=await tx.accountingSettings.findUniqueOrThrow({where:{id:'primary'}});openDate(input.date,s.lockedThrough);balanced(lines);
  for(const l of lines){exact(l.debit,s.precision);exact(l.credit,s.precision);await tx.ledgerAccount.findUniqueOrThrow({where:{code:l.accountCode}});}
  return tx.ledgerEntry.create({data:{...input,actorId:actor.id,lines:{create:lines}},include:{lines:true}});
 }
 private async apply(tx:Tx,actor:SessionUser,c:AccountingCommand):Promise<{id?:string;prior?:unknown;[key:string]:unknown}>{
  if(c.action==='cost')return {...await costCommand(tx,actor,c.cost)};
  if(c.action==='setup'){if(await tx.accountingSettings.count())throw new ConflictException('Accounting setup is immutable; currency changes require a controlled migration');return tx.accountingSettings.create({data:{id:'primary',companyName:c.companyName,currency:c.currency,precision:c.precision}});}
  const s=await tx.accountingSettings.findUnique({where:{id:'primary'}});if(!s)throw new ConflictException('Configure company and currency first');
  if(c.action==='account')return tx.ledgerAccount.create({data:{code:c.code,name:c.name,kind:c.kind}});
  if(c.action==='document'){
   openDate(c.date,s.lockedThrough);
   if(c.kind==='INVOICE'){
    if(!c.customerId||c.supplierId||c.purchaseId)throw new BadRequestException('Invoice requires a customer');
    const customer=await tx.customer.findUnique({where:{id:c.customerId}});if(!customer?.active)throw new BadRequestException('Active customer required');
    if(c.orderId){const order=await tx.salesOrder.findUnique({where:{id:c.orderId}});if(!order||order.customerId!==c.customerId||['DRAFT','CANCELLED'].includes(order.status))throw new BadRequestException('Order does not belong to customer or is not confirmed');}
   }else{
    if(!c.supplierId||c.customerId||c.orderId||!c.externalReference)throw new BadRequestException('Bill requires supplier and supplier invoice reference');
    const supplier=await tx.supplier.findUnique({where:{id:c.supplierId}});if(!supplier?.active)throw new BadRequestException('Active supplier required');
    if(c.purchaseId){
     const purchase=await tx.purchaseRequest.findUnique({where:{id:c.purchaseId},include:{purchaseRequestLine_request:{include:{goodsReceiptLine_purchaseLine:{include:{receipt:true}}}},budgetApproval_request:true}});
     if(!purchase||purchase.supplierId!==c.supplierId||!purchase.purchaseReference||purchase.currency!==s.currency||!purchase.acknowledgementReference)throw new BadRequestException('Acknowledged authorized supplier purchase in company currency required');
     if(!['APPROVED','PARTIALLY_RECEIVED','RECEIVED'].includes(purchase.status)||!purchase.budgetApproval_request.some(b=>b.decision==='APPROVED'))throw new BadRequestException('Finance-approved purchase and recorded supplier acknowledgement required');
     const billedDocs=await tx.accountingDocument.findMany({where:{kind:'BILL',purchaseId:purchase.id,status:{in:['DRAFT','POSTED']}}});
     const prior=new Map<string,string>();
     for(const d of billedDocs){for(const raw of d.lines as {purchaseLineId?:string;quantity?:string}[]){if(raw.purchaseLineId&&raw.quantity)prior.set(raw.purchaseLineId,D(prior.get(raw.purchaseLineId)??0).plus(raw.quantity).toString());}}
     for(const l of c.lines){
      if(!l.purchaseLineId||!l.quantity||!l.unitPrice)throw new BadRequestException('Every matched supplier bill line requires PO line, quantity and unit price');
      const poLine=purchase.purchaseRequestLine_request.find(pl=>pl.id===l.purchaseLineId);if(!poLine)throw new BadRequestException('Bill line does not belong to the purchase order');
      if(!D(l.unitPrice).eq(poLine.estimatedUnitCost))throw new BadRequestException('Supplier bill unit price does not match the purchase order');
      const billAmount=D(l.quantity).mul(l.unitPrice);if(!D(l.amount).eq(billAmount))throw new BadRequestException('Supplier bill line amount does not equal quantity times PO unit price');
      const received=poLine.goodsReceiptLine_purchaseLine.filter(r=>r.receipt.receivedAt.toISOString().slice(0,10)<=c.date).reduce((n,r)=>n.plus(r.quantity.toFixed()),D(0));
      const alreadyBilled=D(prior.get(poLine.id)??0);
      if(alreadyBilled.plus(l.quantity).gt(received))throw new ConflictException('Supplier bill quantity exceeds matched goods receipt quantity');
      if(alreadyBilled.plus(l.quantity).gt(poLine.quantity))throw new ConflictException('Supplier bill quantity exceeds the purchase order line');
      prior.set(poLine.id,alreadyBilled.plus(l.quantity).toString());
      const receiptDates=poLine.goodsReceiptLine_purchaseLine.map(r=>r.receipt.receivedAt.toISOString().slice(0,10));
      if(receiptDates.length&&c.date<receiptDates.sort()[0]!)throw new BadRequestException('Supplier bill cannot precede the earliest goods receipt');
     }
    }
   }
   let total=D(0);for(const l of c.lines){await this.account(tx,l.accountCode,c.kind==='INVOICE'?['REVENUE']:['EXPENSE','ASSET']);const tax=exact(l.taxAmount,s.precision);if(tax.gt(0)){if(!l.taxAccountCode)throw new BadRequestException('Tax account required');await this.account(tx,l.taxAccountCode,['TAX']);}total=total.plus(exact(l.amount,s.precision)).plus(tax);}
   exact(total.toString(),s.precision);
   const {action:_,reason:__,lines,...data}=c;void _;void __;
   const purchaseMatched=c.kind==='BILL'&&!!c.purchaseId;
   const purchaseMatchReason=purchaseMatched?'PO, goods receipt and supplier bill quantities and prices match':'Supplier bill is not linked to a matched purchase order';
   return tx.accountingDocument.create({data:{...data,currency:s.currency,total,lines:json(lines),purchaseMatched,purchaseMatchReason}});
  }
  if(c.action==='cancel'){const d=await tx.accountingDocument.findUnique({where:{id:c.id}});if(!d||d.status!=='DRAFT')throw new ConflictException('Only draft documents can be cancelled');openDate(d.date,s.lockedThrough);return {...await tx.accountingDocument.update({where:{id:d.id},data:{status:'CANCELLED'}}),prior:{status:d.status}};}
  if(c.action==='post'){
   const d=await tx.accountingDocument.findUnique({where:{id:c.id}});if(!d)throw new NotFoundException('Document not found');if(d.status!=='DRAFT')throw new ConflictException('Only draft documents can be posted');
   if(d.kind==='BILL'&&!d.purchaseMatched)throw new ConflictException(d.purchaseMatchReason??'Supplier bill must match an acknowledged purchase order and goods receipt');
   await this.account(tx,c.controlAccount,[d.kind==='INVOICE'?'RECEIVABLE':'PAYABLE']);
   const invoice=d.kind==='INVOICE';const lines:{accountCode:string;debit:string;credit:string}[]=[{accountCode:c.controlAccount,debit:invoice?d.total.toString():'0',credit:invoice?'0':d.total.toString()}];
   for(const l of d.lines as {accountCode:string;amount:string;taxAccountCode?:string;taxAmount:string}[]){lines.push({accountCode:l.accountCode,debit:invoice?'0':l.amount,credit:invoice?l.amount:'0'});if(D(l.taxAmount).gt(0))lines.push({accountCode:l.taxAccountCode!,debit:invoice?'0':l.taxAmount,credit:invoice?l.taxAmount:'0'});}
   await this.entry(tx,actor,{reference:'POST/'+d.reference,date:d.date,sourceType:'DOCUMENT',sourceId:d.id,reason:c.reason},lines);
   return {...await tx.accountingDocument.update({where:{id:d.id},data:{status:'POSTED'}}),prior:{status:d.status}};
  }
  if(c.action==='payment'){
   const d=await tx.accountingDocument.findUnique({where:{id:c.documentId},include:{payments:true}});if(!d||d.status!=='POSTED')throw new ConflictException('Posted document required');if(c.date<d.date)throw new BadRequestException('Payment cannot precede document');
   if(d.kind==='BILL'&&!d.purchaseMatched)throw new ConflictException('Unmatched supplier bill cannot be paid');
   const paid=d.payments.reduce((a,p)=>a.plus(p.amount),D(0));paymentLimit(exact(c.amount,s.precision).toString(),d.total.minus(paid).toString());
   await this.account(tx,c.bankAccount,['BANK']);await this.account(tx,c.clearingAccount,['CLEARING']);
   const original=await tx.ledgerEntry.findUniqueOrThrow({where:{sourceType_sourceId:{sourceType:'DOCUMENT',sourceId:d.id}},include:{lines:{include:{account:true}}}});
   const control=original.lines.find(l=>l.account.kind===(d.kind==='INVOICE'?'RECEIVABLE':'PAYABLE'))!;
   const p=await tx.accountingPayment.create({data:{reference:c.reference,documentId:d.id,date:c.date,amount:c.amount,bankAccount:c.bankAccount}});
   const incoming=d.kind==='INVOICE';await this.entry(tx,actor,{reference:'PAY/'+p.reference,date:c.date,sourceType:'PAYMENT',sourceId:p.id,reason:c.reason},[{accountCode:c.clearingAccount,debit:incoming?c.amount:'0',credit:incoming?'0':c.amount},{accountCode:control.accountCode,debit:incoming?'0':c.amount,credit:incoming?c.amount:'0'}]);return p;
  }
  if(c.action==='statement'){openDate(c.date,s.lockedThrough);await this.account(tx,c.bankAccount,['BANK']);exact(c.amount,s.precision);return tx.accountingBankLine.create({data:{reference:c.reference,date:c.date,bankAccount:c.bankAccount,amount:c.amount,description:c.description}});}
  if(c.action==='reconcile'){
   const b=await tx.accountingBankLine.findUnique({where:{id:c.statementId}}),p=await tx.accountingPayment.findUnique({where:{id:c.paymentId},include:{document:true,statement:true}});
   if(!b||!p||b.paymentId||p.statement)throw new ConflictException('Unmatched bank line and payment required');
   const incoming=p.document.kind==='INVOICE';if(b.bankAccount!==p.bankAccount||!b.amount.eq(incoming?p.amount:p.amount.negated())||b.date<p.date)throw new ConflictException('Bank account, direction, amount or dates do not match');
   const e=await tx.ledgerEntry.findUniqueOrThrow({where:{sourceType_sourceId:{sourceType:'PAYMENT',sourceId:p.id}},include:{lines:{include:{account:true}}}});const clearing=e.lines.find(l=>l.account.kind==='CLEARING')!;
   await this.entry(tx,actor,{reference:'BANK/'+b.reference,date:b.date,sourceType:'BANK',sourceId:b.id,reason:c.reason},[{accountCode:b.bankAccount,debit:incoming?p.amount.toString():'0',credit:incoming?'0':p.amount.toString()},{accountCode:clearing.accountCode,debit:incoming?'0':p.amount.toString(),credit:incoming?p.amount.toString():'0'}]);
   return {...await tx.accountingBankLine.update({where:{id:b.id},data:{paymentId:p.id}}),prior:{paymentId:null}};
  }
  if(c.action==='journal'){
   for(const l of c.lines){await this.account(tx,l.accountCode,['BANK','CLEARING','REVENUE','EXPENSE','TAX','ASSET','LIABILITY','EQUITY']);}
   return this.entry(tx,actor,{reference:c.reference,date:c.date,sourceType:'JOURNAL',sourceId:randomUUID(),reason:c.reason},c.lines);
  }
  if(c.action==='reverse'){
   const e=await tx.ledgerEntry.findUnique({where:{id:c.id},include:{lines:true}});if(!e||!['DOCUMENT','JOURNAL'].includes(e.sourceType))throw new ConflictException('Only invoices, bills and manual journals can be reversed');if(c.date<e.date)throw new BadRequestException('Reversal cannot precede original entry');
   if(await tx.costRecord.count({where:{sourceLineId:{in:e.lines.map(l=>l.id)}}}))throw new ConflictException('Entry has allocated inventory/production costs');
   if(e.sourceType==='DOCUMENT'){if(await tx.accountingPayment.count({where:{documentId:e.sourceId}}))throw new ConflictException('Settled documents require a credit/refund workflow');await tx.accountingDocument.update({where:{id:e.sourceId},data:{status:'REVERSED'}});}
   return this.entry(tx,actor,{reference:'REV/'+e.reference,date:c.date,sourceType:'REVERSAL',sourceId:e.id,reversalOf:e.id,reason:c.reason},e.lines.map(l=>({accountCode:l.accountCode,debit:l.credit.toString(),credit:l.debit.toString()})));
  }
  if(c.action==='close'){
   openDate(c.through,s.lockedThrough);
   if(await tx.accountingDocument.count({where:{status:'DRAFT',date:{lte:c.through}}}))throw new ConflictException('Resolve draft documents before closing');
   if(await tx.accountingBankLine.count({where:{paymentId:null,date:{lte:c.through}}})||await tx.accountingPayment.count({where:{statement:null,date:{lte:c.through}}}))throw new ConflictException('Reconcile bank lines and payments before closing');
   return {...await tx.accountingSettings.update({where:{id:'primary'},data:{lockedThrough:c.through}}),prior:{lockedThrough:s.lockedThrough}};
  }
  throw new BadRequestException('Unsupported accounting action');
 }
}
import { costCommand } from './costing.js';


