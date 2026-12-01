import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planningPeriods } from '../src/forecasting/planning-periods.js';
test('monthly MRP periods advance at Nairobi midnight without repeating the prior UTC date',()=>{
 assert.deepEqual(planningPeriods('2026-12-01','2027-02-01','MONTH'),[
  {start:'2026-11-30T21:00:00.000Z',end:'2026-12-31T21:00:00.000Z'},
  {start:'2026-12-31T21:00:00.000Z',end:'2027-01-31T21:00:00.000Z'},
 ]);
});
test('weekly projections clip to the requested horizon and preserve contiguous boundaries',()=>{
 assert.deepEqual(planningPeriods('2027-01-01','2027-01-10','WEEK'),[
  {start:'2026-12-31T21:00:00.000Z',end:'2027-01-03T21:00:00.000Z'},
  {start:'2027-01-03T21:00:00.000Z',end:'2027-01-09T21:00:00.000Z'},
 ]);
 assert.deepEqual(planningPeriods('2028-02-29','2028-03-02','MONTH'),[
  {start:'2028-02-28T21:00:00.000Z',end:'2028-02-29T21:00:00.000Z'},
  {start:'2028-02-29T21:00:00.000Z',end:'2028-03-01T21:00:00.000Z'},
 ]);
 assert.throws(()=>planningPeriods('2027-01-10','2027-01-01','MONTH'),RangeError);
});
