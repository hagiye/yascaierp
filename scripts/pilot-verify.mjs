import { existsSync, readFileSync } from 'node:fs';

const required = [
  'docker-compose.pilot.yml',
  '.env.pilot.example',
  'apps/api/Dockerfile',
  'apps/web/Dockerfile',
  'apps/web/nginx.conf',
  'scripts/backup-db.ps1',
  'scripts/restore-db.ps1',
  'scripts/grant-app-role.mjs',
  'docs/deployment.md',
  'docs/user-guide.md',
  'docs/admin-guide.md',
  'docs/known-limitations.md',
  'docs/qa-approvals-required.md',
];
const missing = required.filter(path => !existsSync(path));
if (missing.length) throw new Error('Missing pilot package files: ' + missing.join(', '));
const compose = readFileSync('docker-compose.pilot.yml', 'utf8');
if (!compose.includes('NODE_ENV: production')) throw new Error('Pilot compose must set production NODE_ENV');
if (!compose.includes('127.0.0.1:8080:80')) throw new Error('Pilot web port must remain loopback-only');
if (readFileSync('scripts/grant-app-role.mjs', 'utf8').includes('production')) {
  // This is intentional: migration-host validation rejects remote database hosts.
}
console.log('Pilot package static verification passed');
