import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demand } from '../src/materials/calculation.js';
test('BOM demand applies output/material conversions, yield and conservative Decimal rounding',()=>{
 assert.equal(demand('100','0.001','1','0.8','500000','0.001'),'62.5');
 assert.equal(demand('1','1','3','1','1','1'),'0.333334');
 // Exact product is 1.496713383936; demand rounds upward to six places.
 assert.equal(demand('12.123456','1','1','1','0.123456','1'),'1.496714');
 assert.throws(()=>demand('99999999999999','1','1','0.001','99999999999999','1'));
});
