import { z } from 'zod';
const moneySchema=z.string().regex(/^(0|[1-9]\d{0,17})(\.\d{1,6})?$/);
const reason=z.string().trim().min(3).max(1000);
const base={date:z.iso.date(),reason};
export const costingCommandSchema=z.discriminatedUnion('operation',[
 z.object({...base,operation:z.literal('allocate'),category:z.enum(['MATERIAL','FREIGHT','DUTY','LABOR','OVERHEAD']),lotId:z.uuid().optional(),batchId:z.uuid().optional(),sourceLineId:z.uuid(),amount:moneySchema.refine(v=>/[1-9]/.test(v)),targetAccount:z.string().min(1)}).strict().refine(v=>['MATERIAL','FREIGHT','DUTY'].includes(v.category)?!!v.lotId&&!v.batchId:!!v.batchId&&!v.lotId,'Select a raw lot for landed costs or a batch for conversion costs'),
 z.object({...base,operation:z.literal('issue'),movementId:z.uuid(),targetAccount:z.string().min(1)}).strict(),
 z.object({...base,operation:z.literal('scrap'),batchId:z.uuid(),amount:moneySchema.refine(v=>/[1-9]/.test(v)),targetAccount:z.string().min(1)}).strict(),
 z.object({...base,operation:z.literal('complete'),batchId:z.uuid(),targetAccount:z.string().min(1)}).strict(),
]);
export type CostingCommand=z.infer<typeof costingCommandSchema>;

const str=z.string();
export const costingSnapshotSchema=z.object({
 records:z.array(z.object({id:str,category:str,date:str,reason:str,lotId:str.nullable(),batchId:str.nullable(),sourceLineId:str.nullable(),movementId:str.nullable(),amount:str,quantity:str.nullable(),accountCode:str,entryId:str.nullable()})),
 lots:z.array(z.object({id:str,reference:str,receivedQuantity:str,onHandQuantity:str})),
 batches:z.array(z.object({id:str,reference:str,unit:str,status:str})),
 sources:z.array(z.object({id:str,reference:str,account:str,amount:str})),
 summaries:z.array(z.object({batchId:str,reference:str,unit:str,input:str,scrap:str,wip:str,output:str.nullable(),costPerUnit:str.nullable()})),
 issues:z.array(z.object({id:str,reference:str,batchId:str.nullable(),lotId:str,quantityDelta:str})),
});
