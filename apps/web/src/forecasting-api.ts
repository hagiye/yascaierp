import { forecastListSchema,forecastOptionsSchema,forecastLineViewSchema,forecastCreateSchema,forecastRevisionInputSchema,forecastReviewInputSchema,demandPlanInputSchema,demandPlanViewSchema,baselineViewSchema,type ForecastBucket } from '@yascai/shared';
import { request } from './api';
const get=async(path:string)=>(await request('/api/forecasting'+path)).json();
const post=async(path:string,input:unknown,csrf:string)=>(await request('/api/forecasting'+path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(input)})).json();
export async function getForecasts(){return forecastListSchema.parse(await get(''));}
export async function getForecastOptions(){return forecastOptionsSchema.parse(await get('/options'));}
export async function createForecast(input:unknown,csrf:string){return forecastLineViewSchema.parse(await post('',forecastCreateSchema.parse(input),csrf));}
export async function reviseForecast(id:string,input:unknown,csrf:string){return forecastLineViewSchema.parse(await post('/lines/'+id+'/revise',forecastRevisionInputSchema.parse(input),csrf));}
export async function reviewForecast(id:string,input:unknown,csrf:string){return forecastLineViewSchema.parse(await post('/revisions/'+id+'/review',forecastReviewInputSchema.parse(input),csrf));}
export async function createDemandPlan(input:unknown,csrf:string){return demandPlanViewSchema.parse(await post('/plans',demandPlanInputSchema.parse(input),csrf));}
export async function getForecastBaseline(customerId:string,productId:string,bucket:ForecastBucket){return baselineViewSchema.parse(await get('/baseline?'+new URLSearchParams({customerId,productId,bucket})));}
