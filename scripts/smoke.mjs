import assert from 'node:assert/strict';

// Run with `npm run dev` and the local PostgreSQL service already running.
for (const origin of ['http://127.0.0.1:3000', 'http://127.0.0.1:5173']) {
  for (const [path, expected] of [
    ['/api/health', { status: 'ok', service: 'yascai-api' }],
    ['/api/ready', { status: 'ready', database: 'up' }],
  ]) {
    const response = await fetch(origin + path, { signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200, origin + path);
    assert.deepEqual(await response.json(), expected);
    console.log('PASS', origin + path);
  }
}
const page = await fetch('http://127.0.0.1:5173/', { signal: AbortSignal.timeout(10000) });
assert.equal(page.status, 200);
assert.match(await page.text(), /YASCAI SmartERP/);
console.log('PASS frontend HTML');
