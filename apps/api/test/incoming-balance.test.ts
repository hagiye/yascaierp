import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D } from '../src/materials/calculation.js';
import { incomingUsableOnHand } from '../src/materials/incoming-balance.js';
test('partial acceptance conserves restricted physical stock through reservations and issues',()=>{
 const lot={incomingWorkflowVersion:1,receivedQuantity:new D('10'),acceptedQuantity:new D('3.000001'),onHandQuantity:new D('10')};
 assert.equal(incomingUsableOnHand(lot).toFixed(),'3.000001');
 // Issuing accepted stock cannot make held/rejected stock available.
 assert.equal(incomingUsableOnHand({...lot,onHandQuantity:new D('6.999999')}).toFixed(),'0');
 assert.equal(incomingUsableOnHand({...lot,onHandQuantity:new D('8')}).minus('0.5').toFixed(),'0.500001');
 assert.equal(incomingUsableOnHand({...lot,acceptedQuantity:new D('0')}).toFixed(),'0');
 assert.equal(incomingUsableOnHand({...lot,acceptedQuantity:null}).toFixed(),'0');
});
test('legacy stock balances retain their historical semantics without fabricated acceptance',()=>{
 assert.equal(incomingUsableOnHand({incomingWorkflowVersion:0,receivedQuantity:new D('10'),acceptedQuantity:null,onHandQuantity:new D('4')}).toFixed(),'4');
});
