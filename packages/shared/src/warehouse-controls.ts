import { z } from 'zod';
import { quantitySchema } from './catalog.js';
const id=z.uuid(),text=z.string().trim().min(3).max(4000),nonnegative=z.string().regex(/^(0|[1-9]\d{0,13})(\.\d{1,6})?$/),barcode=z.string().trim().min(1).max(100);
const reason={reason:text};
export const warehouseCommandSchema=z.discriminatedUnion('action',[
 z.object({...reason,action:z.literal('bin'),code:z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,39}$/),name:text,area:text}).strict(),
 z.object({...reason,action:z.literal('raw-putaway'),rawLotId:id,binId:id}).strict(),
 z.object({...reason,action:z.literal('pack'),batchId:id,unitCount:z.number().int().min(1).max(1000000),quantityPerUnit:quantitySchema}).strict(),
 z.object({...reason,action:z.literal('labels'),receiptId:id,binId:id,count:z.number().int().min(1).max(500)}).strict(),
 z.object({...reason,action:z.literal('move-label'),barcode,binId:id}).strict(),
 z.object({...reason,action:z.literal('start-count'),rawLotId:id.optional(),receiptId:id.optional(),binId:id}).strict().refine(v=>!!v.rawLotId!==!!v.receiptId,'Choose a raw lot or finished Store receipt'),
 z.object({...reason,action:z.literal('submit-count'),countId:id,countedQuantity:nonnegative.optional(),observedBarcodes:z.array(barcode).max(10000).optional()}).strict().refine(v=>v.countedQuantity!==undefined!==!!v.observedBarcodes,'Enter quantity for raw stock or scanned labels for finished stock').refine(v=>!v.observedBarcodes||new Set(v.observedBarcodes).size===v.observedBarcodes.length,'Do not scan an individual label twice'),
 z.object({...reason,action:z.literal('decide-count'),countId:id,decision:z.enum(['APPROVE','REJECT']),journalEntryId:id.optional()}).strict(),
]);
export const warehouseRequestSchema=z.object({key:id,command:warehouseCommandSchema}).strict();
export type WarehouseCommand=z.infer<typeof warehouseCommandSchema>;
export const warehouseSnapshotSchema=z.object({
 bins:z.array(z.object({id,code:z.string(),name:z.string(),area:z.string(),barcode:z.string(),active:z.boolean()})),
 rawLots:z.array(z.object({id,reference:z.string(),material:z.string(),unit:z.string(),onHand:z.string(),reserved:z.string(),status:z.string(),binId:id.nullable()})),
 batches:z.array(z.object({id,reference:z.string(),product:z.string(),unit:z.string(),released:z.string(),unitCount:z.number().nullable(),quantityPerUnit:z.string().nullable(),labelCount:z.number()})),
 receipts:z.array(z.object({id,reference:z.string(),batchId:id,batchReference:z.string(),lotReference:z.string(),product:z.string(),unit:z.string(),quantity:z.string(),manufacturedOn:z.string(),expiresOn:z.string().nullable()})),
 labels:z.array(z.object({id,barcode:z.string(),sequence:z.number(),receiptId:id,packId:id,quantity:z.string(),status:z.string(),binId:id.nullable(),shipmentItemId:id.nullable(),batchReference:z.string(),product:z.string(),unit:z.string(),lotReference:z.string(),manufacturedOn:z.string(),expiresOn:z.string().nullable(),unitCount:z.number()})),
 counts:z.array(z.object({id,reference:z.string(),rawLotId:id.nullable(),receiptId:id.nullable(),binId:id,expectedQuantity:z.string(),countedQuantity:z.string().nullable(),lotVersion:z.number(),status:z.string(),createdById:id,createdAt:z.string(),reason:z.string(),decision:z.object({decision:z.string(),actorId:id,reason:z.string(),quantityDelta:z.string(),valueDelta:z.string(),journalEntryId:id.nullable()}).nullable()})),
 journals:z.array(z.object({id,reference:z.string(),date:z.string()})),
});
export type WarehouseSnapshot=z.infer<typeof warehouseSnapshotSchema>;
