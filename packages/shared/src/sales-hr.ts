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
    id: z.uuid(), reference: z.string(), status: z.string(), customerId: z.uuid(),
    customerName: z.string(), validUntil: z.string(), currency: z.string(), total: z.string(),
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
export type CreditProfile = z.infer<typeof creditProfileSchema>;
export type CollectionPromise = z.infer<typeof collectionPromiseSchema>;
export type PayrollRunCreate = z.infer<typeof payrollRunCreateSchema>;
export type PayrollRunDecision = z.infer<typeof payrollRunDecisionSchema>;
