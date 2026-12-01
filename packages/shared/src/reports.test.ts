import { test } from 'vitest';
import assert from 'node:assert/strict';
import { reportQuerySchema,reportScheduleSchema } from './reports.js';

test('report query validates range, timezone and strict filters',()=>{
 assert.equal(reportQuerySchema.safeParse({kind:'ORDERS',from:'2026-11-30',to:'2026-11-01'}).success,false);
 assert.equal(reportQuerySchema.safeParse({kind:'ORDERS',from:'2026-11-01',to:'2026-11-30',timezone:'Not/AZone'}).success,false);
 assert.equal(reportQuerySchema.safeParse({kind:'ORDERS',from:'2026-11-01',to:'2026-11-30'}).success,true);
});

test('report schedules require valid recipients and execution settings',()=>{
 const base={idempotencyKey:'3d8cb4c0-fad3-4bc6-b7c4-e8b2f9e7f9fd',expectedVersion:0,name:'DEMO/UNAPPROVED weekly',query:{kind:'ORDERS',from:'2026-11-01',to:'2026-11-30'},recipientIds:['3d8cb4c0-fad3-4bc6-b7c4-e8b2f9e7f9fe'],enabled:true,frequency:'WEEKLY',time:'09:00',timezone:'Africa/Nairobi',weekday:1,dayOfMonth:1,window:'PREVIOUS_PERIOD'};
 assert.equal(reportScheduleSchema.safeParse(base).success,true);
 assert.equal(reportScheduleSchema.safeParse({...base,recipientIds:[base.recipientIds[0],base.recipientIds[0]]}).success,false);
});
