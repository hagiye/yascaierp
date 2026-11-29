import { expect,it } from 'vitest';
import { permissionsForRoles,loginSchema,sessionUserSchema } from './auth.js';
it('ADMIN/Production cannot approve QA; Finance and QC privileges remain independent',()=>{
 expect(permissionsForRoles(['ADMIN'])).not.toContain('qa.release');expect(permissionsForRoles(['PRODUCTION'])).not.toContain('qc.review');expect(permissionsForRoles(['QA_MANAGER'])).toContain('qa.release');expect(permissionsForRoles(['ADMIN'])).not.toContain('finance.approve');expect(permissionsForRoles(['FINANCE'])).toContain('finance.approve');
});
it('login rejects role injection and session DTO rejects private fields',()=>{
 expect(loginSchema.safeParse({email:'demo@example.invalid',password:'demo',roles:['ADMIN']}).success).toBe(false);
 expect(loginSchema.parse({email:'DEMO@example.invalid',password:'demo'}).email).toBe('demo@example.invalid');
 expect(sessionUserSchema.safeParse({id:'bad',passwordHash:'secret'}).success).toBe(false);
});
