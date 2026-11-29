import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { validateEnvironment } from '../src/config.js';
test('scrypt uses random salts, validates passwords and rejects malformed hashes',async()=>{
 const value='DEMO/UNAPPROVED strong password';const first=await hashPassword(value);const second=await hashPassword(value);
 assert.notEqual(first,second);assert.equal(await verifyPassword(value,first),true);assert.equal(await verifyPassword('wrong',first),false);assert.equal(await verifyPassword(value,'scrypt$bad'),false);
 await assert.rejects(()=>hashPassword('short'));
});
test('production requires HTTPS and exact trusted origin',()=>{
 assert.throws(()=>validateEnvironment({NODE_ENV:'production',DATABASE_URL:'postgresql://localhost/test',WEB_ORIGIN:'http://localhost:5173'}));
 assert.throws(()=>validateEnvironment({DATABASE_URL:'postgresql://localhost/test',WEB_ORIGIN:'https://example.invalid/path'}));
});
