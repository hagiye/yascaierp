import { expect, it } from 'vitest';
import { quotationCreateSchema, creditProfileSchema, collectionPromiseSchema, payrollRunCreateSchema, permissionsForRoles } from './index.js';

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
