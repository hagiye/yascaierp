import { test } from 'vitest';
import assert from 'node:assert/strict';
import { attendanceQuerySchema,leaveInputSchema,monthlyAttendanceSchema,overtimeInputSchema } from './attendance.js';

test('attendance filters accept department, date and month',()=>{
 assert.equal(attendanceQuerySchema.safeParse({date:'2026-11-30',department:'HR',search:''}).success,true);
 assert.equal(attendanceQuerySchema.safeParse({month:'2026-13'}).success,false);
});
test('leave and overtime enforce date and approved overtime bounds',()=>{
 assert.equal(leaveInputSchema.safeParse({employeeId:'3d8cb4c0-fad3-4bc6-b7c4-e8b2f9e7f9fd',fromDate:'2026-11-30',toDate:'2026-12-01',reason:'DEMO/UNAPPROVED annual leave'}).success,true);
 assert.equal(overtimeInputSchema.safeParse({employeeId:'3d8cb4c0-fad3-4bc6-b7c4-e8b2f9e7f9fd',date:'2026-11-30',minutes:1441,reason:'DEMO/UNAPPROVED'}).success,false);
 assert.equal(overtimeInputSchema.safeParse({employeeId:'3d8cb4c0-fad3-4bc6-b7c4-e8b2f9e7f9fd',date:'2026-11-30',minutes:60,reason:'DEMO/UNAPPROVED'}).success,true);
});
test('monthly attendance summary is structural and no payroll claim is embedded',()=>{
 const summary=monthlyAttendanceSchema.parse({month:'2026-11',timezone:'Africa/Nairobi',rows:[]});
 assert.equal(summary.month,'2026-11');
 assert.equal(JSON.stringify(summary).includes('grossPay'),false);
});
