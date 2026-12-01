import { reportCatalogSchema,reportSnapshotSchema,reportRunSchema,reportRunSummarySchema,reportDefinitionSchema,reportRecipientsSchema,reportRequestSchema,reportScheduleSchema,type ReportQuery,type ReportRequest,type ReportScheduleInput } from '@yascai/shared';
import { z } from 'zod';
import { request } from './api';
const post=(path:string,body:unknown,csrf:string)=>request(path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)});
export async function getReportCatalog(){return reportCatalogSchema.parse(await (await request('/api/reports/catalog')).json());}
export async function getReportRecipients(){return reportRecipientsSchema.parse(await (await request('/api/reports/recipients')).json());}
export async function previewReport(query:ReportQuery){const p=new URLSearchParams();for(const [k,v] of Object.entries(query))if(v!==undefined&&v!=='')p.set(k,String(v));return reportSnapshotSchema.parse(await (await request('/api/reports/preview?'+p)).json());}
export async function runReport(input:ReportRequest,csrf:string){const parsed=reportRequestSchema.parse(input);return reportRunSummarySchema.parse(await (await post('/api/reports/run',parsed,csrf)).json());}
export async function getReportRun(id:string){return reportRunSchema.parse(await (await request('/api/reports/runs/'+id)).json());}
export async function getReportSchedules(){return z.array(reportDefinitionSchema.extend({recipientIds:z.array(z.string().uuid())})).parse(await (await request('/api/reports/schedules')).json());}
export async function saveReportSchedule(input:ReportScheduleInput,csrf:string){const parsed=reportScheduleSchema.parse(input);return reportDefinitionSchema.parse(await (await post('/api/reports/schedules',parsed,csrf)).json());}
export async function getScheduleRuns(id:string){return z.array(reportRunSummarySchema).parse(await (await request('/api/reports/schedules/'+id+'/runs')).json());}
export async function runSavedReport(id:string,csrf:string){return reportRunSummarySchema.parse(await (await post('/api/reports/schedules/'+id+'/run',{},csrf)).json());}
export function reportExportUrl(id:string,format:'PDF'|'XLSX'){return '/api/reports/runs/'+encodeURIComponent(id)+'/export?format='+format;}
