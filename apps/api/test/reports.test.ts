import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { reportQuerySchema,type SessionUser } from '@yascai/shared';
import { permissionsForRoles } from '@yascai/shared';
import { assertReportAccess } from '../src/reports/catalog.js';
import { makeSnapshot } from '../src/reports/dataset.js';
import { nextOccurrence,scheduledQuery } from '../src/reports/calendar.js';
import { sanitizeReportSpreadsheetCell } from '../src/reports/reports.service.js';

function actor():SessionUser{return {id:randomUUID(),displayName:'DEMO/UNAPPROVED',email:'demo@example.invalid',developmentOnly:true,roles:['MARKETING'],permissions:permissionsForRoles(['MARKETING'])};}

test('report access is role-scoped and department/filter aware',()=>{
 const q=reportQuerySchema.parse({kind:'ORDERS',from:'2026-11-01',to:'2026-11-30'});
 assert.equal(assertReportAccess(actor(),q).title,'Customer orders and fulfillment');
 assert.throws(()=>assertReportAccess(actor(),{...q,department:'FINANCE'}),/Department/);
 assert.throws(()=>assertReportAccess(actor(),{...q,materialId:randomUUID()}),/Filter not applicable/);
});

test('snapshot totals use persisted decimal arithmetic and consistent missing values',()=>{
 const q=reportQuerySchema.parse({kind:'ORDERS',from:'2026-11-01',to:'2026-11-30',timezone:'Africa/Nairobi'});
 const snapshot=makeSnapshot(q,[{id:randomUUID(),occurredAt:new Date('2026-11-10T08:00:00Z'),link:'/orders/demo',cells:{reference:'DEMO/UNAPPROVED',product:'Demo',customer:'Demo',unit:'KG',status:'CONFIRMED',ordered:'10.123456',shipped:'2.123456',remaining:'8.000000',due:'2026-12-01'}},{id:randomUUID(),occurredAt:new Date('2026-11-11T08:00:00Z'),link:null,cells:{reference:'DEMO/UNAPPROVED',product:'Demo',customer:'Demo',unit:'KG',status:'CONFIRMED',ordered:null,shipped:'1.000000',remaining:null,due:null}}],new Date('2026-11-30T12:00:00Z'));
 assert.equal(snapshot.rows.length,2);
 const ordered=snapshot.totals.find(t=>t.key==='ordered');
 assert.equal(ordered?.value,'10.123456');
 assert.equal(ordered?.known,1);
 assert.equal(ordered?.missing,1);
});

test('spreadsheet formula injection is neutralized',()=>{
 assert.equal(sanitizeReportSpreadsheetCell('=HYPERLINK("x")'),`'=HYPERLINK("x")`);
 assert.equal(sanitizeReportSpreadsheetCell('+SUM(A1:A2)'),"'+SUM(A1:A2)");
 assert.equal(sanitizeReportSpreadsheetCell('@cmd'),"'@cmd");
 assert.equal(sanitizeReportSpreadsheetCell('\t=1'),"'"+'\t'+"=1");
 assert.equal(sanitizeReportSpreadsheetCell('DEMO/UNAPPROVED'),'DEMO/UNAPPROVED');
 assert.equal(sanitizeReportSpreadsheetCell(null),'');
});

test('local schedule occurrences and previous-period windows are deterministic',()=>{
 const rule={frequency:'WEEKLY' as const,time:'09:00',timezone:'Africa/Nairobi',weekday:1,dayOfMonth:1,window:'PREVIOUS_PERIOD' as const};
 const next=nextOccurrence(rule,new Date('2026-11-30T06:00:00Z'));
 assert.equal(next.toISOString(),'2026-12-07T06:00:00.000Z');
 const q=reportQuerySchema.parse({kind:'ORDERS',from:'2026-11-01',to:'2026-11-30',timezone:'Africa/Nairobi'});
 const window=scheduledQuery(q,rule,new Date('2026-12-07T06:00:00Z'));
 assert.equal(window.from,'2026-11-30');
 assert.equal(window.to,'2026-12-06');
});
