import { dashboardSummarySchema,dashboardTrendsSchema,orderWorkflowSchema } from '@yascai/shared';
import { request } from './api';
export async function getDashboardSummary(from?:string,to?:string){
 const p=new URLSearchParams();if(from)p.set('from',from);if(to)p.set('to',to);
 const r=await request('/api/dashboard/summary'+(p.size?'?'+p:''));return dashboardSummarySchema.parse(await r.json());
}
export async function getDashboardTrends(from?:string,to?:string,period:'WEEK'|'MONTH'|'YEAR'='MONTH'){
 const p=new URLSearchParams({period});if(from)p.set('from',from);if(to)p.set('to',to);
 const r=await request('/api/dashboard/trends?'+p);return dashboardTrendsSchema.parse(await r.json());
}
export async function getOrderWorkflow(orderId:string){
 const r=await request('/api/orders/'+orderId+'/workflow');return orderWorkflowSchema.parse(await r.json());
}
