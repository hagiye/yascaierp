import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Local live check. Never print the credentials, session cookie or CSRF token.
const origin = 'http://127.0.0.1:5173';
const credentials = JSON.parse(await readFile(new URL('../apps/api/.dev-accounts.json', import.meta.url), 'utf8'));
const account = credentials.accounts.find(a => a.role === 'ADMIN');
assert.ok(account, 'Run npm run seed:dev first');
const call = (path, options = {}) => fetch(origin + path, { signal: AbortSignal.timeout(10000), ...options });
const signedIn = await call('/api/auth/login', {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: account.email, password: account.password }),
});
assert.equal(signedIn.status, 200, 'Live development login');
const session = await signedIn.json();
const cookie = signedIn.headers.get('set-cookie')?.split(';')[0];
assert.ok(cookie, 'Session cookie issued');
assert.equal(session.user.permissions.includes('qa.release'), false, 'ADMIN has no QA release permission');
assert.equal((await call('/api/auth/me', { headers: { Cookie: cookie } })).status, 200);
assert.equal((await call('/api/workspace', { headers: { Cookie: cookie } })).status, 200);
assert.equal((await call('/api/__auth_test/qa', { method: 'POST', headers: { Cookie: cookie } })).status, 404, 'Test probes are not shipped');
assert.equal((await call('/api/auth/logout', { method: 'POST', headers: { Cookie: cookie, Origin: origin } })).status, 403, 'CSRF token required');
assert.equal((await call('/api/auth/logout', { method: 'POST', headers: { Cookie: cookie, Origin: origin, 'X-CSRF-Token': session.csrfToken } })).status, 204);
assert.equal((await call('/api/auth/me', { headers: { Cookie: cookie } })).status, 401, 'Revoked cookie cannot be replayed');
console.log('PASS live proxied login, me, workspace, CSRF protection, logout and session revocation; ADMIN has no QA authority; test-only routes are absent.');
