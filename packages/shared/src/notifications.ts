import { z } from 'zod';
export const notificationLinkSchema=z.union([
 z.enum(['/forecasting','/planning']),
 z.string().regex(/^\/planning\?(runId|planId)=[a-f0-9-]{36}$/),
 z.string().regex(/^\/notifications\?sourceId=[a-f0-9-]{36}$/),
 z.string().regex(/^\/(orders|materials\/requests|procurement\/requests|incoming-qc\/lots|incoming-qc\/specifications|manufacturing\/batches|qc\/final\/batches|qa-release\/batches|pre-delivery\/transfers|pre-delivery\/lots|shipping\/shipments|reports\/runs)\/[a-f0-9-]{36}$/),
]);
export const notificationPrioritySchema=z.enum(['NORMAL','HIGH','CRITICAL']);
export const notificationDepartmentSchema=z.enum(['MARKETING','PRODUCTION','STORE','PROCUREMENT','FINANCE','QC','QA','DISPATCH','PLANNING','MANAGEMENT','REPORTING']);
export const notificationQuerySchema=z.object({
 search:z.string().trim().max(200).default(''),
 status:z.enum(['ALL','UNREAD','UNACKNOWLEDGED','ESCALATED']).default('ALL'),
 priority:notificationPrioritySchema.optional(),department:notificationDepartmentSchema.optional(),
 sourceId:z.uuid().optional(),
 page:z.coerce.number().int().min(1).max(10000).default(1),
}).strict();
export type NotificationQuery=z.infer<typeof notificationQuerySchema>;
export const notificationPreferencesSchema=z.object({mutedDepartments:z.array(notificationDepartmentSchema).max(11)}).strict();
export const notificationCenterSchema=z.object({
 items:z.array(z.object({id:z.uuid(),title:z.string(),message:z.string(),link:notificationLinkSchema,priority:notificationPrioritySchema,department:notificationDepartmentSchema,eventType:z.string(),createdAt:z.iso.datetime(),readAt:z.iso.datetime().nullable(),acknowledgedAt:z.iso.datetime().nullable(),acknowledgementDueAt:z.iso.datetime().nullable(),escalatedAt:z.iso.datetime().nullable(),activity:z.array(z.object({action:z.string(),createdAt:z.iso.datetime()}))})),
 unreadCount:z.number().int().nonnegative(),total:z.number().int().nonnegative(),hasMore:z.boolean(),
});
export const notificationSourceSchema=z.object({reference:z.string(),fields:z.array(z.object({label:z.string(),value:z.string()}))}).strict();
