import { expect, it } from 'vitest';
import { quotationCreateSchema, quotationRevisionSchema, salesNegotiationSchema, contractSignSchema, contractAmendmentSchema, quotationConvertSchema, creditProfileSchema, collectionPromiseSchema, payrollRunCreateSchema, permissionsForRoles } from './index.js';

const id = '11111111-1111-4111-8111-111111111111';

it('validates sales and collection boundaries and rejects empty quotations', () => {
  expect(quotationCreateSchema.safeParse({
    idempotencyKey: id, customerId: id, validUntil: '2030-01-31', currency: 'ETB',
    lines: [{ productId: id, quantity: '10.000000', unitPrice: '12.500000' }],
    reason: 'DEMO/UNAPPROVED quotation',
  }).success).toBe(true);
  expect(quotationCreateSchema.safeParse({
    idempotencyKey: id, customerId: id, validUntil: '2030-01-31', currency: 'etb',
    lines: [], reason: 'DEMO/UNAPPROVED quotation',
  }).success).toBe(false);
  expect(creditProfileSchema.safeParse({
    idempotencyKey: id, customerId: id, creditLimit: '1000.000000', currency: 'ETB',
    approvedUntil: '2030-01-31', reason: 'DEMO/UNAPPROVED credit approval',
  }).success).toBe(true);
  expect(collectionPromiseSchema.safeParse({
    idempotencyKey: id, documentId: id, promisedAmount: '100.000000',
    promisedAt: '2030-01-31', reason: 'DEMO/UNAPPROVED collection promise',
  }).success).toBe(true);
  expect(payrollRunCreateSchema.safeParse({
    idempotencyKey: id, month: '2030-01', reason: 'DEMO/UNAPPROVED payroll preview',
  }).success).toBe(true);
});

it('validates quotation revision, negotiation, signed contract, amendment and conversion boundaries', () => {
  expect(quotationRevisionSchema.safeParse({
    idempotencyKey: id, validUntil: '2030-01-31', currency: 'ETB',
    lines: [{ productId: id, quantity: '10.000000', unitPrice: '12.500000' }],
    reason: 'DEMO/UNAPPROVED negotiated revision',
  }).success).toBe(true);
  expect(salesNegotiationSchema.safeParse({
    idempotencyKey: id, type: 'CUSTOMER_MEETING', summary: 'DEMO/UNAPPROVED customer meeting',
    outcome: 'Customer requested a revised quantity', reason: 'DEMO/UNAPPROVED negotiation evidence',
  }).success).toBe(true);
  expect(contractSignSchema.safeParse({
    idempotencyKey: id, effectiveAt: '2030-01-01', expiresAt: '2030-12-31',
    signedDocumentUrl: 'https://example.invalid/demo-contract.pdf',
    parties: [{ name: 'DEMO Customer', role: 'Customer' }, { name: 'YASCAI & Family PLC', role: 'Supplier' }],
    totalCommitment: '1000.000000', currency: 'ETB', paymentSchedule: [],
    reason: 'DEMO/UNAPPROVED signed contract approval',
  }).success).toBe(true);
  expect(contractAmendmentSchema.safeParse({
    idempotencyKey: id, changes: { deliveryTerms: 'DEMO amendment' }, effectiveAt: '2030-02-01',
    reason: 'DEMO/UNAPPROVED contract amendment',
  }).success).toBe(true);
  expect(quotationConvertSchema.safeParse({
    idempotencyKey: id, contractId: id, reference: 'SO-DEMO-1',
    deliveryDueAt: '2030-02-01T21:00:00Z', requirements: 'DEMO/UNAPPROVED conversion',
    reason: 'DEMO/UNAPPROVED approved quotation conversion',
  }).success).toBe(true);
});

it('separates quotation, credit, collection and payroll authorities', () => {
  expect(permissionsForRoles(['MARKETING'])).toContain('sales-extension.write');
  expect(permissionsForRoles(['MARKETING'])).not.toContain('sales-extension.approve');
  expect(permissionsForRoles(['FINANCE'])).toContain('sales-extension.approve');
  expect(permissionsForRoles(['MARKETING'])).toContain('collections.write');
  expect(permissionsForRoles(['FINANCE'])).toContain('collections.approve');
  expect(permissionsForRoles(['HR'])).toContain('payroll.integration');
  expect(permissionsForRoles(['HR'])).not.toContain('payroll.approve');
  expect(permissionsForRoles(['PAYROLL_REVIEWER'])).toContain('payroll.approve');
});
