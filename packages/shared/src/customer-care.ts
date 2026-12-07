import { z } from 'zod';
import { quantitySchema } from './catalog.js';

const id = z.uuid();
const text = z.string().trim().min(1).max(4000);
const instant = z.iso.datetime({ offset: true }).transform(v => new Date(v).toISOString());

export const complaintSeveritySchema = z.enum(['LOW','MEDIUM','HIGH','CRITICAL']);
export const complaintCreateSchema = z.object({
  idempotencyKey: id,
  customerId: id,
  shipmentId: id.optional(),
  orderId: id.optional(),
  batchId: id.optional(),
  quantity: quantitySchema,
  allegedIssue: text,
  severity: complaintSeveritySchema,
  reportedAt: instant,
  promisedResponseAt: instant,
  evidence: z.array(z.object({name:text,url:text}).strict()).max(20).default([]),
}).strict();
export const complaintTriageSchema = z.object({
  idempotencyKey: id,
  reason: text,
  severity: complaintSeveritySchema.optional(),
  qaOwnerId: id,
  productionOwnerId: id,
  dueAt: instant,
}).strict();
export const complaintDispositionSchema = z.object({
  idempotencyKey: id,
  reason: text,
  disposition: z.enum(['NO_DEFECT','INFORMATION','TECHNICAL_SUPPORT','RETURN','REPLACEMENT','CREDIT','REFUND','RECALL','REWORK','DISPOSE']),
  rootCause: z.string().trim().max(4000).optional(),
  correctiveAction: z.string().trim().max(4000).optional(),
  preventiveAction: z.string().trim().max(4000).optional(),
}).strict();
export const returnCreateSchema = z.object({
  idempotencyKey: id,
  complaintId: id,
  reason: text,
  quantity: quantitySchema,
}).strict();
export const returnReceiveSchema = z.object({
  idempotencyKey: id,
  reason: text,
  receivedQuantity: quantitySchema,
  location: z.string().trim().min(1).max(200).default('DEMO/UNAPPROVED QUARANTINE'),
}).strict();
export const recallCreateSchema = z.object({
  idempotencyKey: id,
  complaintId: id.optional(),
  reason: text,
  severity: complaintSeveritySchema,
  scope: z.array(z.object({shipmentId:id,deliveredQuantity:quantitySchema}).strict()).min(1).max(100),
}).strict();
export const recallActionSchema = z.object({
  idempotencyKey: id,
  reason: text,
}).strict();
export const recallRecoverSchema = recallActionSchema.extend({
  affected: z.array(z.object({
    shipmentId: id,
    recoveredQuantity: quantitySchema,
    dispositionQuantity: quantitySchema.default('0'),
    unrecoveredReason: z.string().trim().max(1000).optional(),
  }).strict()).min(1).max(100),
}).strict();
export const complaintViewSchema = z.object({
  id,
  reference: z.string(),
  status: z.string(),
  severity: complaintSeveritySchema,
  customer: z.object({id,name:z.string()}).strict(),
  shipment: z.object({id,reference:z.string()}).strict().nullable(),
  order: z.object({id,reference:z.string()}).strict().nullable(),
  batch: z.object({id,reference:z.string()}).strict().nullable(),
  owner: z.string(),
  quantity: quantitySchema,
  allegedIssue: z.string(),
  reportedAt: z.iso.datetime(),
  promisedResponseAt: z.iso.datetime(),
  disposition: z.string().nullable(),
  dispositionReason: z.string().nullable(),
  investigations: z.array(z.object({
    id,department:z.string(),owner:z.string(),dueAt:z.iso.datetime(),status:z.string(),findings:z.string().nullable(),rootCause:z.string().nullable(),
  }).strict()),
  returns: z.array(z.object({
    id,reference:z.string(),status:z.string(),expectedQuantity:quantitySchema,receivedQuantity:quantitySchema,location:z.string(),
  }).strict()),
  recalls: z.array(z.object({
    id,reference:z.string(),status:z.string(),severity:complaintSeveritySchema,scopeVersion:z.number().int(),
  }).strict()),
  capas: z.array(z.object({
    id,reference:z.string(),status:z.string(),dueAt:z.iso.datetime(),rootCause:z.string().nullable(),
  }).strict()),
}).strict();
export const complaintListSchema = z.array(complaintViewSchema);
export type ComplaintCreate = z.infer<typeof complaintCreateSchema>;
export type ComplaintTriage = z.infer<typeof complaintTriageSchema>;
export type ComplaintDisposition = z.infer<typeof complaintDispositionSchema>;
export type ReturnCreate = z.infer<typeof returnCreateSchema>;
export type ReturnReceive = z.infer<typeof returnReceiveSchema>;
export type RecallCreate = z.infer<typeof recallCreateSchema>;
export type RecallAction = z.infer<typeof recallActionSchema>;
export type RecallRecover = z.infer<typeof recallRecoverSchema>;
