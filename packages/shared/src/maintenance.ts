import { z } from 'zod';

export const maintenanceIdempotencySchema = z.string().uuid();
export const decimalMaintenanceSchema = z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/).refine(v => Number(v) > 0, 'Quantity must be greater than zero');

export const equipmentCreateSchema = z.object({
  idempotencyKey: maintenanceIdempotencySchema,
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  serialNumber: z.string().trim().min(1).max(120).nullable(),
  location: z.string().trim().min(2).max(120),
  workCenterId: z.string().uuid().nullable(),
  criticality: z.enum(['LOW','MEDIUM','HIGH','CRITICAL']),
  reason: z.string().trim().min(8).max(500),
}).strict();

export const maintenancePlanCreateSchema = z.object({
  idempotencyKey: maintenanceIdempotencySchema,
  equipmentId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  frequencyDays: z.number().int().min(1).max(3650),
  meterInterval: decimalMaintenanceSchema.nullable(),
  nextDueAt: z.iso.datetime(),
  instructions: z.string().trim().min(8).max(2000),
  reason: z.string().trim().min(8).max(500),
}).strict();

export const workOrderCreateSchema = z.object({
  idempotencyKey: maintenanceIdempotencySchema,
  equipmentId: z.string().uuid(),
  planId: z.string().uuid().nullable(),
  type: z.enum(['PREVENTIVE','BREAKDOWN','CORRECTIVE','CALIBRATION']),
  priority: z.enum(['LOW','MEDIUM','HIGH','CRITICAL']),
  description: z.string().trim().min(8).max(2000),
  scheduledStartAt: z.iso.datetime(),
  scheduledEndAt: z.iso.datetime(),
  reason: z.string().trim().min(8).max(500),
}).strict().refine(v => Date.parse(v.scheduledEndAt) > Date.parse(v.scheduledStartAt), 'Scheduled end must follow start');

export const workOrderActionSchema = z.object({
  idempotencyKey: maintenanceIdempotencySchema,
  action: z.enum(['START','COMPLETE','HOLD','CANCEL']),
  reason: z.string().trim().min(8).max(500),
  startedAt: z.iso.datetime().nullable().optional(),
  completedAt: z.iso.datetime().nullable().optional(),
  downtimeMinutes: z.number().int().min(0).max(525600).nullable().optional(),
  failureCause: z.string().trim().max(2000).nullable().optional(),
  workPerformed: z.string().trim().max(5000).nullable().optional(),
}).strict();

export const sparePartIssueSchema = z.object({
  idempotencyKey: maintenanceIdempotencySchema,
  workOrderId: z.string().uuid(),
  partCode: z.string().trim().min(2).max(40),
  partName: z.string().trim().min(2).max(120),
  quantity: decimalMaintenanceSchema,
  reason: z.string().trim().min(8).max(500),
}).strict();

export const maintenanceOptionsSchema = z.object({
  workCenters: z.array(z.object({ id: z.string().uuid(), code: z.string(), name: z.string() }).strict()),
  equipment: z.array(z.object({
    id: z.string().uuid(), code: z.string(), name: z.string(), status: z.string(),
  }).strict()),
  spareParts: z.array(z.object({ id: z.string().uuid(), code: z.string(), name: z.string(), availableQuantity: z.string() }).strict()),
}).strict();

export const maintenanceDashboardSchema = z.object({
  equipmentCount: z.number().int().nonnegative(),
  overduePlans: z.number().int().nonnegative(),
  openWorkOrders: z.number().int().nonnegative(),
  criticalWorkOrders: z.number().int().nonnegative(),
  totalDowntimeMinutes: z.number().int().nonnegative(),
  workOrders: z.array(z.object({
    id: z.string().uuid(), reference: z.string(), status: z.string(), type: z.string(),
    priority: z.string(), description: z.string(), scheduledStartAt: z.string(), scheduledEndAt: z.string(),
    actualStartAt: z.string().nullable(), actualEndAt: z.string().nullable(),
    downtimeMinutes: z.number().int().nonnegative(), equipment: z.object({ id: z.string().uuid(), code: z.string(), name: z.string() }).strict(),
  }).strict()),
  capacityBlocks: z.array(z.object({
    workCenterId: z.string().uuid(), workCenterName: z.string(), workOrderId: z.string().uuid(), startAt: z.string(), endAt: z.string(),
  }).strict()),
}).strict();

export type EquipmentCreate = z.infer<typeof equipmentCreateSchema>;
export type MaintenancePlanCreate = z.infer<typeof maintenancePlanCreateSchema>;
export type WorkOrderCreate = z.infer<typeof workOrderCreateSchema>;
export type WorkOrderAction = z.infer<typeof workOrderActionSchema>;
export type SparePartIssue = z.infer<typeof sparePartIssueSchema>;
