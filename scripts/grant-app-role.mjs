import pg from 'pg';

const user = process.env.POSTGRES_APP_USER ?? '';
if (!/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(user)) {
  throw new Error('POSTGRES_APP_USER must be a safe PostgreSQL identifier');
}
const quoted = '"' + user.replaceAll('"', '""') + '"';
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const url = new URL(databaseUrl);
if (!['localhost', '127.0.0.1', 'postgres'].includes(url.hostname)) {
  throw new Error('Pilot role grants may only target a local Compose PostgreSQL host');
}
const database = url.pathname.replace(/^\//, '').replaceAll('"', '');
if (!/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(database)) {
  throw new Error('POSTGRES_DB must be a safe PostgreSQL identifier');
}

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
try {
  await client.query('GRANT CONNECT ON DATABASE "' + database + '" TO ' + quoted);
  await client.query('GRANT USAGE ON SCHEMA public TO ' + quoted);
  await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ' + quoted);
  await client.query('GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ' + quoted);
  await client.query('ALTER DEFAULT PRIVILEGES FOR USER "' + decodeURIComponent(url.username) + '" IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ' + quoted);
  await client.query('ALTER DEFAULT PRIVILEGES FOR USER "' + decodeURIComponent(url.username) + '" IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ' + quoted);
  console.log('Runtime database role privileges granted');
} finally {
  await client.end();
}
