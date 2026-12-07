import { z } from 'zod';
const id=z.uuid(),text=z.string().trim().min(3).max(10000),code=z.string().trim().min(1).max(200);
const base={reason:text};
export const qmsCommandSchema=z.discriminatedUnion('action',[
 z.object({...base,action:z.literal('sop'),code,title:code,content:text,demoOnly:z.boolean().default(true)}).strict(),
 z.object({...base,action:z.literal('calibration'),instrumentReference:code,certificateReference:code,validFrom:z.iso.date(),validUntil:z.iso.date(),outcome:z.enum(['PASS','FAIL']),evidence:text}).strict().refine(v=>v.validUntil>v.validFrom,'Calibration expiry must follow calibration date'),
 z.object({...base,action:z.literal('review'),documentId:id,decision:z.enum(['QA_APPROVE','PRODUCTION_APPROVE','WITHDRAW'])}).strict(),
 z.object({...base,action:z.literal('coa'),releaseId:id,sopId:id}).strict(),
 z.object({...base,action:z.literal('investigate'),complaintId:id,department:z.enum(['QA','PRODUCTION']),findings:text,rootCause:text,evidence:text}).strict(),
 z.object({...base,action:z.literal('capa-plan'),complaintId:id,ownerId:id,dueAt:z.iso.datetime({offset:true}),rootCause:text,correctiveAction:text,preventiveAction:text}).strict(),
 z.object({...base,action:z.literal('capa-implement'),capaId:id,evidence:text}).strict(),
 z.object({...base,action:z.literal('capa-verify'),capaId:id,effective:z.boolean(),evidence:text}).strict(),
 z.object({...base,action:z.literal('complaint-close'),complaintId:id,customerResponse:text}).strict(),
 z.object({...base,action:z.literal('complaint-disposition'),complaintId:id,disposition:z.enum(['NO_DEFECT','INFORMATION','TECHNICAL_SUPPORT','RETURN','REPLACEMENT','CREDIT','REFUND','RECALL','REWORK','DISPOSE'])}).strict(),
 z.object({...base,action:z.literal('recall-start'),batchId:id,complaintId:id.optional(),severity:z.enum(['LOW','MEDIUM','HIGH','CRITICAL'])}).strict(),
 z.object({...base,action:z.literal('recall-approve'),recallId:id}).strict(),
 z.object({...base,action:z.literal('recall-recover'),recallId:id,shipmentId:id,recoveredQuantity:z.string().regex(/^(0|[1-9]\d{0,13})(\.\d{1,6})?$/),dispositionQuantity:z.string().regex(/^(0|[1-9]\d{0,13})(\.\d{1,6})?$/),unrecoveredReason:z.string().trim().max(1000).optional()}).strict(),
 z.object({...base,action:z.literal('recall-close'),recallId:id}).strict(),
]);
export type QmsCommand=z.infer<typeof qmsCommandSchema>;
export const qmsRequestSchema=z.object({key:id,command:qmsCommandSchema}).strict();
export const qmsTraceSchema=z.object({batchId:id.optional(),rawLotId:id.optional()}).strict().refine(v=>!!v.batchId!==!!v.rawLotId,'Choose one batch or raw material lot');
export type QmsTrace=z.infer<typeof qmsTraceSchema>;
export const qmsTraceResultSchema=z.array(z.object({batchId:id,batchReference:z.string(),status:z.string(),product:z.string(),orderId:id,customer:z.object({id,name:z.string()}),materials:z.array(z.object({lotId:id,reference:z.string(),quantity:z.string()})),lots:z.array(z.object({id,reference:z.string(),shipments:z.array(z.object({id,reference:z.string(),status:z.string(),quantity:z.string(),unitId:id,shipmentItemId:id}))}))}));
export type QmsTraceResult=z.infer<typeof qmsTraceResultSchema>;
export const qmsSnapshotSchema=z.object({
 documents:z.array(z.object({id,kind:z.string(),code:z.string(),revision:z.number(),createdById:id,createdAt:z.string(),body:z.record(z.string(),z.unknown()),status:z.string(),decisions:z.array(z.object({decision:z.string(),actorId:id,reason:z.string(),createdAt:z.string()}))})),
 capas:z.array(z.object({id,reference:z.string(),complaintId:id,status:z.string(),ownerId:id,dueAt:z.string(),rootCause:z.string().nullable(),correctiveAction:z.string().nullable(),preventiveAction:z.string().nullable(),effectivenessEvidence:z.string().nullable()})),
 investigations:z.array(z.object({id,complaintId:id,department:z.string(),ownerId:id,status:z.string(),dueAt:z.string()})),
 recalls:z.array(z.object({id,reference:z.string(),status:z.string(),scopeSnapshot:z.unknown()})),
 history:z.array(z.object({id,actorId:id.nullable(),entityId:id,action:z.string(),createdAt:z.string(),reason:z.string().nullable(),priorState:z.unknown(),currentState:z.unknown()})).default([]),
});
export type QmsSnapshot=z.infer<typeof qmsSnapshotSchema>;
