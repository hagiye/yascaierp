import { z } from 'zod';
import { decimalSchema } from './catalog.js';
const id=z.uuid(),text=z.string().trim().min(1).max(4000);
export const forecastBucketSchema=z.enum(['WEEK','MONTH']);
export type ForecastBucket=z.infer<typeof forecastBucketSchema>;
export function forecastPeriod(date:string,bucket:ForecastBucket){
 const d=new Date(date+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)throw new Error('Invalid calendar date');
 if(bucket==='MONTH')d.setUTCDate(1);else d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
 const start=d.toISOString().slice(0,10);if(bucket==='MONTH')d.setUTCMonth(d.getUTCMonth()+1);else d.setUTCDate(d.getUTCDate()+7);
 return {start:new Date(start+'T00:00:00+03:00').toISOString(),end:new Date(d.toISOString().slice(0,10)+'T00:00:00+03:00').toISOString()};
}
export const forecastRevisionInputSchema=z.object({idempotencyKey:id,reason:text,expectedVersion:z.number().int().nonnegative(),bucket:forecastBucketSchema,date:z.iso.date(),expectedAt:z.iso.datetime(),quantity:decimalSchema.refine(v=>!v.startsWith('-'),'Use a nonnegative quantity'),source:z.enum(['CONTRACT_SCHEDULE','CUSTOMER_EARLY','HISTORICAL_TREND','MANUAL']),confidence:z.enum(['LOW','MEDIUM','HIGH']),sourceReference:text,notes:z.string().trim().max(4000)}).strict().superRefine((v,ctx)=>{const p=forecastPeriod(v.date,v.bucket);if(Date.parse(v.expectedAt)<Date.parse(p.start)||Date.parse(v.expectedAt)>=Date.parse(p.end))ctx.addIssue({code:'custom',message:'Expected date must lie inside the Nairobi period'});});
export const forecastCreateSchema=z.object({reference:z.string().trim().min(1).max(100),customerId:id,contractId:id.nullable(),productId:id,revision:forecastRevisionInputSchema}).strict();
export const forecastReviewInputSchema=z.object({idempotencyKey:id,reason:text,decision:z.enum(['REVIEWED','REJECTED'])}).strict();
export const demandPlanInputSchema=z.object({idempotencyKey:id,reason:text,from:z.iso.date(),to:z.iso.date(),bucket:forecastBucketSchema}).strict().refine(v=>v.to>v.from&&Date.parse(v.to)-Date.parse(v.from)<=2*366*86400000,'Choose a positive horizon of at most two years');
const named=z.object({id,code:z.string(),name:z.string()}).strict();
export const forecastRevisionViewSchema=z.object({id,version:z.number().int(),createdAt:z.iso.datetime(),bucket:forecastBucketSchema,periodStart:z.iso.datetime(),periodEnd:z.iso.datetime(),expectedAt:z.iso.datetime(),quantity:decimalSchema,source:z.string(),confidence:z.string(),sourceReference:z.string(),notes:z.string(),actor:z.string(),status:z.enum(['DRAFT','REVIEWED','REJECTED']),reviewReason:z.string().nullable()}).strict();
export const forecastLineViewSchema=z.object({id,forecastId:id,reference:z.string(),customer:named,contract:z.object({id,reference:z.string()}).strict().nullable(),product:named,unit:named,activeRevisionId:id.nullable(),consumed:decimalSchema,residual:decimalSchema,revisions:z.array(forecastRevisionViewSchema),consumptions:z.array(z.object({id,orderId:id,orderReference:z.string(),orderItemId:id,revisionId:id,quantity:decimalSchema}).strict())}).strict();
export const forecastListSchema=z.array(forecastLineViewSchema);
export const forecastOptionsSchema=z.object({customers:z.array(z.object({...named.shape,contracts:z.array(z.object({id,reference:z.string()}).strict())}).strict()),products:z.array(z.object({...named.shape,unitId:id,unit:z.string()}).strict())}).strict();
export const demandPlanViewSchema=z.object({id,createdAt:z.iso.datetime(),cutoff:z.iso.datetime(),fromAt:z.iso.datetime(),toAt:z.iso.datetime(),bucket:forecastBucketSchema,lines:z.array(z.object({id,product:named,unit:named,source:z.enum(['CONFIRMED','FORECAST']),orderId:id.nullable(),orderItemId:id.nullable(),revisionId:id.nullable(),forecastLineId:id.nullable(),reference:z.string(),customer:z.string(),needAt:z.iso.datetime(),quantity:decimalSchema}).strict())}).strict();
export const baselineQuerySchema=z.object({customerId:id,productId:id,bucket:forecastBucketSchema}).strict();
export const baselineViewSchema=z.object({method:z.literal('MEAN_LAST_3_COMPLETED_PERIODS'),confidence:z.enum(['INSUFFICIENT_HISTORY','LOW','MEDIUM']),quantity:decimalSchema.nullable(),unit:z.string(),periods:z.array(z.object({start:z.iso.datetime(),end:z.iso.datetime(),quantity:decimalSchema,orderCount:z.number().int()}).strict())}).strict();

export const planningRunInputSchema=z.object({
 idempotencyKey:id,
 reason:text,
 demandPlanId:id.nullable().optional(),
 from:z.iso.date(),
 to:z.iso.date(),
 bucket:forecastBucketSchema,
}).strict().refine(v=>v.to>v.from&&Date.parse(v.to)-Date.parse(v.from)<=366*2*86400000,'Choose a positive horizon of at most two years');
export const planningProjectionViewSchema=z.object({
 id,periodStart:z.iso.datetime(),periodEnd:z.iso.datetime(),
 material:named,unit:named,grossRequirement:decimalSchema,openingInventory:decimalSchema,
 reservations:decimalSchema,scheduledReceipts:decimalSchema,safetyStock:decimalSchema,
 endingInventory:decimalSchema,shortage:decimalSchema,plannedPurchase:decimalSchema,
 latestOrderAt:z.iso.datetime().nullable(),infeasible:z.boolean(),
 trace:z.object({demandPlanLineIds:z.array(id),bomIds:z.array(id)}).strict(),
}).strict();
export const purchaseRecommendationViewSchema=z.object({
 id,material:named,unit:named,supplier:z.object({id,code:z.string(),name:z.string()}).strict().nullable(),
 quantity:decimalSchema,needAt:z.iso.datetime(),latestOrderAt:z.iso.datetime(),currency:z.string(),
 estimatedUnitCost:decimalSchema,exchangeRate:decimalSchema,landedCost:decimalSchema,
 baseCurrencyBudget:decimalSchema,infeasible:z.boolean,status:z.string(),
 assumptions:z.record(z.string(),z.union([z.string(),z.number(),z.boolean(),z.null()])),
 paymentMilestones:z.array(z.object({date:z.iso.datetime(),amount:decimalSchema,currency:z.string(),kind:z.enum(['FORECAST','APPROVED','COMMITTED'])}).strict()),
}).strict();
export const planningRunViewSchema=z.object({
 id,createdAt:z.iso.datetime(),cutoff:z.iso.datetime(),fromAt:z.iso.datetime(),toAt:z.iso.datetime(),
 bucket:forecastBucketSchema,demandPlanId:id.nullable(),reason:z.string(),
 assumptions:z.object({baseCurrency:z.string(),horizonDays:z.number().int(),rounding:z.string()}).strict(),
 projections:z.array(planningProjectionViewSchema),
 recommendations:z.array(purchaseRecommendationViewSchema),
}).strict();
export const planningRunListSchema=z.array(z.object({
 id,createdAt:z.iso.datetime(),cutoff:z.iso.datetime(),fromAt:z.iso.datetime(),toAt:z.iso.datetime(),
 bucket:forecastBucketSchema,demandPlanId:id.nullable(),projectionCount:z.number().int(),
 recommendationCount:z.number().int(),pastDueCount:z.number().int(),
}).strict());
export type ForecastCreate=z.infer<typeof forecastCreateSchema>;
export type ForecastRevisionInput=z.infer<typeof forecastRevisionInputSchema>;
export type ForecastReviewInput=z.infer<typeof forecastReviewInputSchema>;
export type DemandPlanInput=z.infer<typeof demandPlanInputSchema>;
export type PlanningRunInput=z.infer<typeof planningRunInputSchema>;

export const productionPlanInputSchema=z.object({
 idempotencyKey:id,
 reason:text,
 demandPlanId:id.nullable().optional(),
 from:z.iso.date(),
 to:z.iso.date(),
}).strict();
export const productionPlanListSchema=z.array(z.object({
 id,reference:z.string(),status:z.enum(['DRAFT','APPROVED','SUPERSEDED','REJECTED']),
 version:z.number().int().nonnegative(),fromAt:z.iso.datetime(),toAt:z.iso.datetime(),
 reason:z.string(),approvedAt:z.iso.datetime().nullable(),batchCount:z.number().int(),
}).strict());
export const plannedBatchViewSchema=z.object({
 id,orderItemId:id.nullable(),product:named,unit:named,
 workCenter:z.object({id,code:z.string(),name:z.string()}).strict(),
 plannedQuantity:decimalSchema,plannedStartAt:z.iso.datetime(),plannedEndAt:z.iso.datetime(),
 actualStartAt:z.iso.datetime().nullable(),actualEndAt:z.iso.datetime().nullable(),
 actualQuantity:decimalSchema,status:z.string(),delayReason:z.string().nullable(),
 responsibility:z.string().nullable(),trace:z.record(z.string(),z.unknown()),
}).strict();
export const productionPlanViewSchema=z.object({
 id,reference:z.string(),status:z.enum(['DRAFT','APPROVED','SUPERSEDED','REJECTED']),
 version:z.number().int().nonnegative(),fromAt:z.iso.datetime(),toAt:z.iso.datetime(),
 reason:z.string(),approvedAt:z.iso.datetime().nullable(),exceptions:z.array(z.object({
  code:z.string(),severity:z.enum(['INFO','WARNING','CRITICAL']),message:z.string(),entityId:id.nullable(),
 }).strict()),batches:z.array(plannedBatchViewSchema),
}).strict();
export type ProductionPlanInput=z.infer<typeof productionPlanInputSchema>;

