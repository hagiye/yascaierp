import { z } from 'zod';
import { costingCommandSchema } from './costing.js';
const text=z.string().trim().min(1).max(200);
const date=z.iso.date();
export const accountKindSchema=z.enum(['RECEIVABLE','PAYABLE','BANK','CLEARING','REVENUE','EXPENSE','TAX','ASSET','LIABILITY','EQUITY']);
export const moneySchema=z.string().regex(/^(0|[1-9]\d{0,17})(\.\d{1,6})?$/);
const positive=moneySchema.refine(v=>/[1-9]/.test(v),'Amount must be positive');
const line=z.object({description:text,accountCode:text,amount:positive,taxAccountCode:text.optional(),taxAmount:moneySchema.default('0'),purchaseLineId:z.uuid().optional(),quantity:moneySchema.optional(),unitPrice:moneySchema.optional()}).strict();
const reason=z.string().trim().min(3).max(1000);
export const accountingCommandSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('cost'),cost:costingCommandSchema}).strict(),
 z.object({action:z.literal('setup'),companyName:text,currency:z.string().regex(/^[A-Z]{3}$/),precision:z.number().int().min(0).max(6)}).strict(),
 z.object({action:z.literal('account'),code:text,name:text,kind:accountKindSchema}).strict(),
 z.object({action:z.literal('document'),reference:text,kind:z.enum(['INVOICE','BILL']),customerId:z.uuid().optional(),supplierId:z.uuid().optional(),orderId:z.uuid().optional(),purchaseId:z.uuid().optional(),externalReference:text.optional(),date,dueDate:date,lines:z.array(line).min(1).max(100),reason}).strict().refine(v=>v.dueDate>=v.date,'Due date precedes document date'),
 z.object({action:z.literal('cancel'),id:z.uuid(),reason}).strict(),
 z.object({action:z.literal('post'),id:z.uuid(),controlAccount:text,reason}).strict(),
 z.object({action:z.literal('payment'),reference:text,documentId:z.uuid(),date,amount:positive,clearingAccount:text,bankAccount:text,reason}).strict(),
 z.object({action:z.literal('statement'),reference:text,date,bankAccount:text,amount:z.string().regex(/^-?(0|[1-9]\d{0,17})(\.\d{1,6})?$/).refine(v=>/[1-9]/.test(v)),description:text,reason}).strict(),
 z.object({action:z.literal('reconcile'),statementId:z.uuid(),paymentId:z.uuid(),reason}).strict(),
 z.object({action:z.literal('reverse'),id:z.uuid(),date,reason}).strict(),
 z.object({action:z.literal('journal'),reference:text,date,reason,lines:z.array(z.object({accountCode:text,debit:moneySchema,credit:moneySchema}).strict()).min(2).max(100)}).strict(),
 z.object({action:z.literal('close'),through:date,reason}).strict(),
]);
export type AccountingCommand=z.infer<typeof accountingCommandSchema>;
export const accountingRequestSchema=z.object({key:z.uuid(),command:accountingCommandSchema}).strict();
const decimal=z.string();
export const accountingSnapshotSchema=z.object({
 settings:z.object({companyName:z.string(),currency:z.string(),precision:z.number(),lockedThrough:z.string().nullable()}).nullable(),
 accounts:z.array(z.object({code:z.string(),name:z.string(),kind:accountKindSchema})),
 customers:z.array(z.object({id:z.string(),name:z.string()})),suppliers:z.array(z.object({id:z.string(),name:z.string()})),
 documents:z.array(z.object({id:z.string(),reference:z.string(),kind:z.string(),status:z.string(),date:z.string(),dueDate:z.string(),total:decimal,paid:decimal,outstanding:decimal,settlement:z.string(),party:z.string(),currency:z.string(),purchaseMatched:z.boolean(),purchaseMatchReason:z.string().nullable(),lines:z.array(line)})),
 payments:z.array(z.object({id:z.string(),reference:z.string(),documentId:z.string(),date:z.string(),amount:decimal,bankAccount:z.string(),reconciled:z.boolean()})),
 statements:z.array(z.object({id:z.string(),reference:z.string(),date:z.string(),amount:decimal,bankAccount:z.string(),description:z.string(),paymentId:z.string().nullable()})),
 entries:z.array(z.object({id:z.string(),reference:z.string(),date:z.string(),reason:z.string(),reversalOf:z.string().nullable(),lines:z.array(z.object({accountCode:z.string(),debit:decimal,credit:decimal}))})),
 trialBalance:z.array(z.object({code:z.string(),name:z.string(),kind:z.string(),debit:decimal,credit:decimal,balance:decimal})),
});
export type AccountingSnapshot=z.infer<typeof accountingSnapshotSchema>;

