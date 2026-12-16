import { z } from 'zod';

const reason = z.string().trim().min(8).max(2000);
const money = z.string().regex(/^(0|[1-9]\d{0,17})(\.\d{1,6})?$/);

export const quotationCreateSchema = z.object({
  idempotencyKey: z.uuid(),
  customerId: z.uuid(),
  validUntil: z.iso.date(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  lines: z.array(z.object({
    productId: z.uuid(),
    quantity: z.string().regex(/^(?:0*[1-9]\d*)(?:\.\d{1,6})?$/),
    unitPrice: money.refine(v => /[1-9]/.test(v), 'Unit price must be positive'),
  }).strict()).min(1).max(100),
  reason,
}).strict();

export const quotationDecisionSchema = z.object({
  idempotencyKey: z.uuid(),
  decision: z.enum(['APPROVE','REJECT','SEND']),
  reason,
}).strict();

export const quotationRevisionSchema = z.object({
  idempotencyKey: z.uuid(),
  validUntil: z.iso.date(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  lines: z.array(z.object({
    productId: z.uuid(),
    quantity: z.string().regex(/^(?:0*[1-9]\d*)(?:\.\d{1,6})?$/),
    unitPrice: money.refine(v => /[1-9]/.test(v), 'Unit price must be positive'),
  }).strict()).min(1).max(100),
  reason,
}).strict();

export const salesNegotiationSchema = z.object({
  idempotencyKey: z.uuid(),
  type: z.enum(['CUSTOMER_MEETING','EMAIL','CALL','COUNTER_OFFER','FOLLOW_UP']),
  summary: z.string().trim().min(8).max(4000),
  outcome: z.string().trim().min(8).max(2000),
  nextFollowUpAt: z.iso.datetime({ offset: true }).nullable().optional(),
  reason: z.string().trim().min(8).max(2000),
}).strict();

export const contractSignSchema = z.object({
  idempotencyKey: z.uuid(),
  effectiveAt: z.iso.date(),
  expiresAt: z.iso.date().nullable().optional(),
  signedDocumentUrl: z.url().refine(v => v.startsWith('https://'), 'Signed contract URL must use HTTPS').nullable(),
  parties: z.array(z.object({ name: z.string().trim().min(1).max(200), role: z.string().trim().min(1).max(100) }).strict()).min(2).max(20),
  totalCommitment: money,
  currency: z.string().regex(/^[A-Z]{3}$/),
  paymentSchedule: z.array(z.object({ dueAt: z.iso.date(), amount: money }).strict()).max(100),
  reason,
}).strict();

export const contractAmendmentSchema = z.object({
  idempotencyKey: z.uuid(),
  changes: z.record(z.string(), z.unknown()).refine(v => Object.keys(v).length > 0, 'At least one amendment change is required'),
  effectiveAt: z.iso.date(),
  reason,
}).strict();

export const quotationConvertSchema = z.object({
  idempotencyKey: z.uuid(),
  contractId: z.uuid(),
  reference: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9/_-]{0,63}$/),
  deliveryDueAt: z.iso.datetime({ offset: true }),
  requirements: z.string().trim().max(4000),
  reason,
}).strict();

export const creditProfileSchema = z.object({
  idempotencyKey: z.uuid(),
  customerId: z.uuid(),
  creditLimit: money,
  currency: z.string().regex(/^[A-Z]{3}$/),
  approvedUntil: z.iso.date(),
  reason,
}).strict();

export const collectionPromiseSchema = z.object({
  idempotencyKey: z.uuid(),
  documentId: z.uuid(),
  promisedAmount: money.refine(v => /[1-9]/.test(v), 'Promise amount must be positive'),
  promisedAt: z.iso.date(),
  reason,
}).strict();

export const payrollRunCreateSchema = z.object({
  idempotencyKey: z.uuid(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  reason,
}).strict();

export const payrollRunDecisionSchema = z.object({
  idempotencyKey: z.uuid(),
  decision: z.enum(['APPROVE','REJECT','MARK_EXPORTED']),
  reason,
}).strict();

export const salesHrSnapshotSchema = z.object({
  quotations: z.array(z.object({
    id: z.uuid(), reference: z.string(), status: z.string(), version: z.number().int().nonnegative(),
    customerId: z.uuid(), customerName: z.string(), validUntil: z.string(), currency: z.string(), total: z.string(),
  }).strict()),
  contracts: z.array(z.object({
    id: z.uuid(), reference: z.string(), customerId: z.uuid(), customerName: z.string(),
    status: z.string(), version: z.number().int().nonnegative(), signedAt: z.string().nullable(),
  }).strict()),
  creditProfiles: z.array(z.object({
    id: z.uuid(), customerId: z.uuid(), customerName: z.string(), status: z.string(),
    creditLimit: z.string(), currency: z.string(), approvedUntil: z.string(),
  }).strict()),
  collectionPromises: z.array(z.object({
    id: z.uuid(), reference: z.string(), documentId: z.uuid(), customerName: z.string(),
    promisedAmount: z.string(), promisedAt: z.string(), status: z.string(),
  }).strict()),
  payrollRuns: z.array(z.object({
    id: z.uuid(), reference: z.string(), month: z.string(), status: z.string(),
    approvedAt: z.string().nullable(), employeeCount: z.number().int().nonnegative(),
  }).strict()),
}).strict();

export type QuotationCreate = z.infer<typeof quotationCreateSchema>;
export type QuotationDecision = z.infer<typeof quotationDecisionSchema>;
export type QuotationRevision = z.infer<typeof quotationRevisionSchema>;
export type SalesNegotiation = z.infer<typeof salesNegotiationSchema>;
export type ContractSign = z.infer<typeof contractSignSchema>;
export type ContractAmendment = z.infer<typeof contractAmendmentSchema>;
export type QuotationConvert = z.infer<typeof quotationConvertSchema>;
export type CreditProfile = z.infer<typeof creditProfileSchema>;
export type CollectionPromise = z.infer<typeof collectionPromiseSchema>;
export type PayrollRunCreate = z.infer<typeof payrollRunCreateSchema>;
export type PayrollRunDecision = z.infer<typeof payrollRunDecisionSchema>;
