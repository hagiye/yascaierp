import { expect, it } from 'vitest';
import { equipmentCreateSchema, maintenancePlanCreateSchema, sparePartIssueSchema, workOrderCreateSchema, permissionsForRoles } from './index.js';

const id = '11111111-1111-4111-8111-111111111111';

it('validates maintenance boundaries and rejects invalid work-order windows', () => {
  expect(equipmentCreateSchema.safeParse({
    idempotencyKey: id, code: 'EQ-001', name: 'Mixer', serialNumber: null, location: 'Line 1',
    workCenterId: id, criticality: 'HIGH', reason: 'DEMO/UNAPPROVED register',
  }).success).toBe(true);
  expect(workOrderCreateSchema.safeParse({
    idempotencyKey: id, equipmentId: id, planId: null, type: 'BREAKDOWN', priority: 'CRITICAL',
    description: 'DEMO/UNAPPROVED breakdown', scheduledStartAt: '2030-01-01T10:00:00Z',
    scheduledEndAt: '2030-01-01T09:00:00Z', reason: 'DEMO/UNAPPROVED test',
  }).success).toBe(false);
  expect(maintenancePlanCreateSchema.safeParse({
    idempotencyKey: id, equipmentId: id, name: 'Monthly inspection', frequencyDays: 30,
    meterInterval: null, nextDueAt: '2030-01-01T10:00:00Z',
    instructions: 'DEMO/UNAPPROVED inspection instructions', reason: 'DEMO/UNAPPROVED plan',
  }).success).toBe(true);
  expect(sparePartIssueSchema.safeParse({
    idempotencyKey: id, workOrderId: id, partCode: 'SP-001', partName: 'Seal',
    quantity: '1.000000', reason: 'DEMO/UNAPPROVED issue',
  }).success).toBe(true);
});

it('keeps maintenance write and approval permissions role-separated', () => {
  expect(permissionsForRoles(['PRODUCTION'])).toContain('maintenance.execute');
  expect(permissionsForRoles(['PRODUCTION'])).not.toContain('maintenance.approve');
  expect(permissionsForRoles(['GENERAL_MANAGER'])).toContain('maintenance.approve');
  expect(permissionsForRoles(['MARKETING'])).not.toContain('maintenance.write');
  expect(permissionsForRoles(['ADMIN'])).not.toContain('maintenance.write');
});
