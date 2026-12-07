import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  complaintCreateSchema,
  complaintTriageSchema,
  recallCreateSchema,
  returnCreateSchema,
  permissionsForRoles,
} from '@yascai/shared';

test('customer complaint intake validates delivery trace fields and decimal quantity', () => {
  const customerId = randomUUID();
  const shipmentId = randomUUID();
  const input = {
    idempotencyKey: randomUUID(),
    customerId,
    shipmentId,
    quantity: '12.500000',
    allegedIssue: 'DEMO/UNAPPROVED adhesive defect',
    severity: 'HIGH',
    reportedAt: '2026-12-05T08:00:00+03:00',
    promisedResponseAt: '2026-12-06T08:00:00+03:00',
  };
  assert.equal(complaintCreateSchema.safeParse(input).success, true);
  assert.equal(complaintCreateSchema.safeParse({ ...input, quantity: '-1' }).success, false);
  assert.equal(complaintCreateSchema.safeParse({ ...input, severity: 'URGENT' }).success, false);
});

test('joint QA and Production triage requires two authorized owner IDs and a due date', () => {
  const result = complaintTriageSchema.safeParse({
    idempotencyKey: randomUUID(),
    reason: 'DEMO/UNAPPROVED joint investigation',
    qaOwnerId: randomUUID(),
    productionOwnerId: randomUUID(),
    dueAt: '2026-12-08T08:00:00+03:00',
  });
  assert.equal(result.success, true);
  assert.equal(complaintTriageSchema.safeParse({ idempotencyKey: randomUUID(), reason: 'missing owners' }).success, false);
});

test('RMA and recall scopes require explicit complaint and shipment boundaries', () => {
  assert.equal(returnCreateSchema.safeParse({
    idempotencyKey: randomUUID(), complaintId: randomUUID(), reason: 'DEMO/UNAPPROVED return', quantity: '2.500000',
  }).success, true);
  assert.equal(recallCreateSchema.safeParse({
    idempotencyKey: randomUUID(), complaintId: randomUUID(), reason: 'DEMO/UNAPPROVED recall',
    severity: 'CRITICAL',
    scope: [{ shipmentId: randomUUID(), deliveredQuantity: '10.000000' }],
  }).success, true);
  assert.equal(recallCreateSchema.safeParse({
    idempotencyKey: randomUUID(), reason: 'missing scope', severity: 'HIGH', scope: [],
  }).success, false);
});

test('customer care permissions separate intake, technical disposition and recall authority', () => {
  const marketing = permissionsForRoles(['MARKETING']);
  const qa = permissionsForRoles(['QA_MANAGER']);
  const production = permissionsForRoles(['PRODUCTION']);
  const admin = permissionsForRoles(['ADMIN']);
  assert.ok(marketing.includes('customer-care.write'));
  assert.ok(production.includes('customer-care.write'));
  assert.ok(qa.includes('customer-care.disposition'));
  assert.ok(qa.includes('customer-care.recall'));
  assert.ok(!admin.includes('customer-care.disposition'));
  assert.ok(!admin.includes('customer-care.recall'));
  assert.ok(!admin.includes('customer-care.close'));
});
