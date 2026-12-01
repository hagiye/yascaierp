import { expect,it } from 'vitest';
import { accountingCommandSchema,moneySchema,permissionsForRoles } from './index.js';
it('rejects negative, exponent and excess money input and invalid calendar dates',()=>{
 for(const amount of ['-1','1e3','NaN','1.1234567'])expect(moneySchema.safeParse(amount).success).toBe(false);
 expect(accountingCommandSchema.safeParse({action:'close',through:'2026-02-30',reason:'DEMO reason'}).success).toBe(false);
 expect(accountingCommandSchema.safeParse({action:'setup',companyName:'DEMO/UNAPPROVED',currency:'USD',precision:7}).success).toBe(false);
});
it('finance alone writes and closes, admin and manager read',()=>{
 expect(permissionsForRoles(['FINANCE'])).toContain('accounting.close');
 expect(permissionsForRoles(['ADMIN'])).not.toContain('accounting.write');
 expect(permissionsForRoles(['GENERAL_MANAGER'])).toContain('accounting.read');
 expect(permissionsForRoles(['MARKETING'])).not.toContain('accounting.read');
});
