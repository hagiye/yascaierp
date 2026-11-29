import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
const parameters = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
function derive(password: string, salt: Buffer): Promise<Buffer> {
 return new Promise((resolve,reject)=>scrypt(password,salt,64,parameters,(error,key)=>error?reject(error):resolve(key)));
}
export async function hashPassword(password: string): Promise<string> {
 if(password.length < 12 || password.length > 128) throw new Error('Passwords must contain 12-128 characters');
 const salt=randomBytes(16); const key=await derive(password,salt);
 return `scrypt$32768$8$3$${salt.toString('hex')}$${key.toString('hex')}`;
}
export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
 const parts=encoded.split('$');
 if(parts.length!==6 || parts.slice(0,4).join('$')!=='scrypt$32768$8$3' || !/^[a-f0-9]{32}$/.test(parts[4]??'') || !/^[a-f0-9]{128}$/.test(parts[5]??'')) return false;
 const key=await derive(password,Buffer.from(parts[4]!,'hex'));
 return timingSafeEqual(key,Buffer.from(parts[5]!,'hex'));
}
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
// Valid constant-cost hash for nonexistent accounts. This is not a usable credential.
export const dummyHash = 'scrypt$32768$8$3$'+'0'.repeat(32)+'$'+'0'.repeat(128);
