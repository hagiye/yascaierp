import { test } from 'node:test';
import assert from 'node:assert/strict';
import { permissionsForRoles, type SessionUser, type Role } from '@yascai/shared';
import { MaintenanceService } from '../src/maintenance/maintenance.service.js';
import type { DatabaseService } from '../src/database.service.js';
import type { OrderNotifications } from '../src/orders/notifications.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const user = (roles: Role[], n = 1) => ({ id: id(n), roles, permissions: permissionsForRoles(roles) } as SessionUser);

test('work order blocks overlapping downtime for the same linked work center', async () => {
  const equipment = { id: id(1), code: 'EQ-1', name: 'Mixer', status: 'ACTIVE', workCenterId: id(2) };
  const tx = {
    maintenanceWorkOrder: {
      findUnique: async () => null,
      findFirst: async () => ({ id: id(3) }),
      create: async () => ({ id: id(4) }),
    },
    maintenanceEquipment: { findUnique: async () => equipment, update: async () => equipment },
    maintenancePlan: { findUnique: async () => null },
    auditEntry: { create: async () => ({}) },
  };
  const db = { client: { $transaction: async (run: (value: typeof tx) => unknown) => run(tx) } } as unknown as DatabaseService;
  const service = new MaintenanceService(db, { publishWorkflow: async () => {} } as unknown as OrderNotifications);
  await assert.rejects(() => service.createWorkOrder({
    idempotencyKey: id(10),
    equipmentId: id(1),
    planId: null,
    type: 'BREAKDOWN',
    priority: 'CRITICAL',
    description: 'DEMO/UNAPPROVED breakdown',
    scheduledStartAt: '2030-01-01T10:00:00Z',
    scheduledEndAt: '2030-01-01T12:00:00Z',
    reason: 'DEMO/UNAPPROVED overlap test',
  }, user(['PRODUCTION'])), /overlaps another maintenance work order/);
});

test('spare-part issue is rejected atomically when stock is insufficient', async () => {
  let issueCreated = 0;
  const tx = {
    maintenancePartIssue: {
      findUnique: async () => null,
      create: async () => { issueCreated += 1; return { id: id(5) }; },
    },
    maintenanceWorkOrder: { findUnique: async () => ({ id: id(4), status: 'IN_PROGRESS' }) },
    maintenanceSparePart: {
      findUnique: async () => ({ id: id(6), code: 'SP-1', name: 'Seal', availableQuantity: { toFixed: () => '0.500000' } }),
      create: async () => ({ code: 'SP-1' }),
      update: async () => ({ id: id(6) }),
    },
    auditEntry: { create: async () => ({}) },
  };
  const db = { client: { $transaction: async (run: (value: typeof tx) => unknown) => run(tx) } } as unknown as DatabaseService;
  const service = new MaintenanceService(db, { publishWorkflow: async () => {} } as unknown as OrderNotifications);
  await assert.rejects(() => service.issueSparePart(id(4), {
    idempotencyKey: id(11),
    workOrderId: id(4),
    partCode: 'SP-1',
    partName: 'Seal',
    quantity: '1.000000',
    reason: 'DEMO/UNAPPROVED spare issue',
  }, user(['PRODUCTION'])), /Insufficient spare-part stock/);
  assert.equal(issueCreated, 0);
});
