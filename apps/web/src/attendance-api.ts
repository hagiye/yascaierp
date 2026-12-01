import { z } from 'zod';
import { attendanceEmployeeSchema,attendanceRecordSchema,leaveRequestSchema,monthlyAttendanceSchema,overtimeRequestSchema,workShiftSchema } from '@yascai/shared';
import { request } from './api';

const post=(path:string,body:unknown,csrf:string)=>request(path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)});
export async function getAttendanceEmployees(query='',department=''){const p=new URLSearchParams({search:query});if(department)p.set('department',department);return z.array(attendanceEmployeeSchema).parse(await (await request('/api/attendance/employees?'+p)).json());}
export async function getAttendanceShifts(){return z.array(workShiftSchema).parse(await (await request('/api/attendance/shifts')).json());}
export async function getAttendanceRecords(date:string){return z.array(attendanceRecordSchema).parse(await (await request('/api/attendance/records?date='+encodeURIComponent(date))).json());}
export async function getMonthlyAttendance(month:string,department=''){const p=new URLSearchParams({month});if(department)p.set('department',department);return monthlyAttendanceSchema.parse(await (await request('/api/attendance/monthly?'+p)).json());}
export async function createLeave(input:{employeeId:string;fromDate:string;toDate:string;reason:string},csrf:string){return leaveRequestSchema.parse(await (await post('/api/attendance/leave',input,csrf)).json());}
export async function createOvertime(input:{employeeId:string;date:string;minutes:number;reason:string},csrf:string){return overtimeRequestSchema.parse(await (await post('/api/attendance/overtime',input,csrf)).json());}
export async function createCorrection(input:{recordId:string;checkInAt:string|null;checkOutAt:string|null;reason:string},csrf:string){return z.object({id:z.string(),recordId:z.string(),employeeId:z.string(),checkInAt:z.string().nullable(),checkOutAt:z.string().nullable(),reason:z.string(),status:z.enum(['PENDING','APPROVED','REJECTED'])}).parse(await (await post('/api/attendance/corrections',input,csrf)).json());}
export async function previewAttendanceImport(input:{sourceFormat:'CSV'|'XLSX';contentBase64:string;filename:string},csrf:string){const parsed=await post('/api/attendance/imports/preview',input,csrf);return z.object({filename:z.string(),mapping:z.record(z.string(),z.string()),rows:z.array(z.record(z.string(),z.string().optional())),deduplicatedCount:z.number(),rejectedCount:z.number()}).parse(await parsed.json());}
