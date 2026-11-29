import { z } from 'zod';
const id=z.uuid();
export const dashboardSummarySchema=z.object({
 openOrders:z.number().int().nonnegative(),
 forecastDemand:z.string(),
 rawMaterialShortages:z.number().int().nonnegative(),
 importOrdersEarly:z.number().int().nonnegative(),
 financeApprovals:z.number().int().nonnegative(),
 productionPlanVsActual:z.object({planned:z.string(),actual:z.string()}).strict(),
 qcPendingFailed:z.object({pending:z.number().int().nonnegative(),failed:z.number().int().nonnegative()}).strict(),
 qaReleaseQueue:z.number().int().nonnegative(),
 preDeliveryReadyStock:z.string(),
 partialOrShippedOrders:z.number().int().nonnegative(),
}).strict();
export const dashboardTrendsSchema=z.object({
 from:z.iso.datetime(),to:z.iso.datetime(),
 weeklyDemand:z.array(z.object({period:z.iso.datetime(),confirmed:z.string(),forecast:z.string()}).strict()),
 byProduct:z.array(z.object({productId:id,product:z.string(),planned:z.string(),actual:z.string()}).strict()),
 qc:z.array(z.object({status:z.enum(['PENDING','PASS','FAIL','HOLD']),count:z.number().int().nonnegative()}).strict()),
 shipments:z.array(z.object({status:z.string(),count:z.number().int().nonnegative()}).strict()),
}).strict();
export const orderWorkflowNodeSchema=z.object({
 id:z.string(),label:z.string(),department:z.string(),status:z.enum(['PENDING','ACTION_REQUIRED','PASSED','BLOCKED','FAILED']),
 responsible:z.string().nullable(),timestamp:z.iso.datetime().nullable(),link:z.string(),detail:z.string(),
}).strict();
export const orderWorkflowSchema=z.object({
 orderId:id,reference:z.string(),status:z.string(),
 batches:z.array(z.object({id:id,reference:z.string(),status:z.string(),nodes:z.array(orderWorkflowNodeSchema)}).strict()),
 nodes:z.array(orderWorkflowNodeSchema),
 blockingGate:z.string().nullable(),nextAction:z.string().nullable(),
}).strict();
