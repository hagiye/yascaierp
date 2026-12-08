import { z } from 'zod';
export const healthSchema = z.object({ status: z.literal('ok'), service: z.literal('yascai-api') }).strict();
export const readinessSchema = z.discriminatedUnion('status', [
 z.object({ status: z.literal('ready'), database: z.literal('up') }).strict(),
 z.object({ status: z.literal('unavailable'), database: z.literal('down') }).strict(),
]);
export type Health = z.infer<typeof healthSchema>;
export type Readiness = z.infer<typeof readinessSchema>;

export * from './auth.js';
export * from './catalog.js';
export * from './orders.js';
export * from './materials.js';
export * from './procurement.js';
export * from './manufacturing.js';
export * from './quality.js';
export * from './release.js';
export * from './warehouse.js';
export * from './shipping.js';
export * from './forecasting.js';
export * from './dashboard.js';
export * from './notifications.js';
export * from './reports.js';
export * from './attendance.js';

export * from './accounting.js';
export * from './costing.js';
export * from './customer-care.js';
export * from './qms.js';
export * from './warehouse-controls.js';
export * from './maintenance.js';
export * from './sales-hr.js';
