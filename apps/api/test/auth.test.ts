import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { validateEnvironment } from '../src/config.js';
import { resolveActiveScope } from '../src/auth/auth.service.js';
test('scrypt uses random salts, validates passwords and rejects malformed hashes',async()=>{
 const value='DEMO/UNAPPROVED strong password';const first=await hashPassword(value);const second=await hashPassword(value);
 assert.notEqual(first,second);assert.equal(await verifyPassword(value,first),true);assert.equal(await verifyPassword('wrong',first),false);assert.equal(await verifyPassword(value,'scrypt$bad'),false);
 await assert.rejects(()=>hashPassword('short'));
});
test('production requires HTTPS and exact trusted origin',()=>{
 assert.throws(()=>validateEnvironment({NODE_ENV:'production',DATABASE_URL:'postgresql://localhost/test',WEB_ORIGIN:'http://localhost:5173'}));
 assert.throws(()=>validateEnvironment({DATABASE_URL:'postgresql://localhost/test',WEB_ORIGIN:'https://example.invalid/path'}));
});
test('tenant scope resolves only to an assigned company, branch and department',()=>{
 const memberships=[
  {companyId:'10000000-0000-4000-8000-000000000001',companyCode:'YASCAI',companyName:'YASCAI',branchId:'10000000-0000-4000-8000-000000000002',branchCode:'ADDIS',branchName:'Addis',departmentId:'10000000-0000-4000-8000-000000000003',departmentCode:'ERP',departmentName:'ERP'},
  {companyId:'10000000-0000-4000-8000-000000000011',companyCode:'OTHER',companyName:'Other',branchId:'10000000-0000-4000-8000-000000000012',branchCode:'BRANCH',branchName:'Branch',departmentId:'10000000-0000-4000-8000-000000000013',departmentCode:'FINANCE',departmentName:'Finance'}
 ];
 assert.equal(resolveActiveScope(memberships,{headers:{}} as never)?.companyCode,'YASCAI');
 assert.equal(resolveActiveScope(memberships,{headers:{'x-yascai-company-id':'10000000-0000-4000-8000-000000000011','x-yascai-department-id':'10000000-0000-4000-8000-000000000013'}} as never)?.departmentCode,'FINANCE');
 assert.equal(resolveActiveScope(memberships,{headers:{'x-yascai-company-id':'10000000-0000-4000-8000-000000000099'}} as never),null);
});
