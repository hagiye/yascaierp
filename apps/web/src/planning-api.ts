import { planningRunInputSchema,planningRunViewSchema,planningRunListSchema,productionPlanInputSchema,productionPlanViewSchema,productionPlanListSchema } from '@yascai/shared';
import { request } from './api';

export async function getPlanningRuns(){const r=await request('/api/forecasting/planning/runs');return planningRunListSchema.parse(await r.json());}
export async function getPlanningRun(id:string){const r=await request('/api/forecasting/planning/runs/'+id);return planningRunViewSchema.parse(await r.json());}
export async function createPlanningRun(input:unknown,csrf:string){
 const parsed=planningRunInputSchema.parse(input);
 const r=await request('/api/forecasting/planning/runs',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(parsed)});
 return planningRunViewSchema.parse(await r.json());
}

export async function getProductionPlans(){const r=await request('/api/forecasting/production-plans');return productionPlanListSchema.parse(await r.json());}
export async function getProductionPlan(id:string){const r=await request('/api/forecasting/production-plans/'+id);return productionPlanViewSchema.parse(await r.json());}
export async function createProductionPlan(input:unknown,csrf:string){
 const parsed=productionPlanInputSchema.parse(input);
 const r=await request('/api/forecasting/production-plans',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(parsed)});
 return productionPlanViewSchema.parse(await r.json());
}
export async function approveProductionPlan(id:string,input:{idempotencyKey:string;reason:string},csrf:string){
 const r=await request('/api/forecasting/production-plans/'+id+'/approve',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(input)});
 return productionPlanViewSchema.parse(await r.json());
}
