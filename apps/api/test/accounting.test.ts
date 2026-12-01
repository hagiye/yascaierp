import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balanced,exact,openDate,paymentLimit } from '../src/accounting/rules.js';
import { AccountingService } from '../src/accounting/accounting.service.js';
import type { DatabaseService } from '../src/database.service.js';
import { permissionsForRoles,type SessionUser } from '@yascai/shared';
test('exact decimal accounting rejects precision loss and balances without floating point',()=>{
 assert.equal(exact('0.1',2).plus(exact('0.2',2)).toString(),'0.3');
 assert.throws(()=>exact('1.001',2));
 balanced([{debit:'0.3',credit:'0'},{debit:'0',credit:'0.1'},{debit:'0',credit:'0.2'}]);
 assert.throws(()=>balanced([{debit:'1',credit:'0'},{debit:'0',credit:'0.99'}]));
 assert.throws(()=>balanced([{debit:'1',credit:'1'}]));
 assert.throws(()=>balanced([{debit:'0',credit:'0'}]));
});
test('locks reject backdating and future posting, payments cannot over-settle',()=>{
 assert.throws(()=>openDate('2026-01-01','2026-01-01'));
 assert.throws(()=>openDate('2999-01-01',null));
 openDate('2026-01-02','2026-01-01');
 paymentLimit('0.3','0.3');assert.throws(()=>paymentLimit('0.31','0.3'));assert.throws(()=>paymentLimit('0','1'));
});
test('service denies admin and production writes before touching persistence',async()=>{
 const service=new AccountingService({} as DatabaseService);
 for(const role of ['ADMIN','PRODUCTION'] as const){const actor={id:'demo',permissions:permissionsForRoles([role])} as SessionUser;await assert.rejects(()=>service.execute(actor,'demo',{action:'setup',companyName:'DEMO/UNAPPROVED',currency:'USD',precision:2}),/denied/);}
});
