import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconciledStatus } from '../src/attendance/attendance.service.js';

test('shift reconciliation marks lateness, missing punches and approved leave',()=>{
 const base={checkInAt:new Date('2026-11-30T05:55:00Z'),checkOutAt:new Date('2026-11-30T14:05:00Z'),shiftStartMinutes:360,shiftLateGrace:10,leaveApproved:false,holiday:false};
 assert.equal(reconciledStatus(base),'PRESENT');
 assert.equal(reconciledStatus({...base,checkInAt:new Date('2026-11-30T06:20:00Z')}),'LATE');
 assert.equal(reconciledStatus({...base,checkOutAt:null}), 'MISSING_PUNCH');
 assert.equal(reconciledStatus({...base,leaveApproved:true}), 'LEAVE');
 assert.equal(reconciledStatus({...base,holiday:true}), 'HOLIDAY');
});
