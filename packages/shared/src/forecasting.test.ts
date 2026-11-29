import { describe,it,expect } from 'vitest';
import { forecastPeriod,forecastRevisionInputSchema } from './forecasting.js';
describe('forecast calendar and boundary contracts',()=>{
 it('aligns Monday and calendar months to Nairobi rather than host UTC',()=>{expect(forecastPeriod('2027-01-01','WEEK')).toEqual({start:'2026-12-27T21:00:00.000Z',end:'2027-01-03T21:00:00.000Z'});expect(forecastPeriod('2028-02-29','MONTH')).toEqual({start:'2028-01-31T21:00:00.000Z',end:'2028-02-29T21:00:00.000Z'});expect(()=>forecastPeriod('2027-02-29','MONTH')).toThrow();});
 it('rejects negative, numeric and outside-period demand while allowing withdrawal',()=>{const v={idempotencyKey:crypto.randomUUID(),reason:'review',expectedVersion:0,bucket:'MONTH',date:'2027-01-05',expectedAt:'2027-01-20T00:00:00.000Z',quantity:'0',source:'MANUAL',confidence:'LOW',sourceReference:'customer',notes:''};expect(forecastRevisionInputSchema.safeParse(v).success).toBe(true);for(const change of [{quantity:-1},{quantity:'-1'},{expectedAt:'2027-02-01T00:00:00.000Z'},{status:'REVIEWED'}])expect(forecastRevisionInputSchema.safeParse({...v,...change}).success).toBe(false);});
});
