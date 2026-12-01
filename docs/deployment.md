# Pilot deployment guide

This is a deployment-ready **isolated pilot package**, not an authorization or package for a YASCAI production deployment.

## Required software

- Windows 11 or a supported Linux host
- Node.js 24.x and npm 11
- Docker Engine/Desktop with Compose v2
- PostgreSQL 17 image as provided by Compose
- TLS termination for any network-accessible pilot

## Known ports and isolation

The pilot Compose file:

- Keeps PostgreSQL on the Compose private network.
- Exposes the web application only on `127.0.0.1:8080`.
- Runs the API on the Compose private network.
- Uses an separate migration/admin PostgreSQL identity and runtime identity.

Do not publish the database or API directly to the internet.

## Pilot setup

1. Copy `.env.pilot.example` to `.env.pilot`.
2. Replace all placeholder passwords and set `WEB_ORIGIN` to the exact HTTPS origin in a real pilot.
3. Generate independent strong secrets. Keep `.env.pilot` outside source control.
4. Run `npm ci`, `npm run db:validate`, `npm run build`, and `npm run pilot:verify`.
5. Run `docker compose --env-file .env.pilot -f docker-compose.pilot.yml up -d --build`.
6. Verify `http://127.0.0.1:8080/api/health` and `http://127.0.0.1:8080/api/ready`.

The loopback web port is intentionally an example for an isolated host. Browser access through TLS requires a reverse proxy or approved hosting platform.

## Environment variables

| Variable | Purpose |
|---|---|
| `POSTGRES_USER` | PostgreSQL initialization/migration identity |
| `POSTGRES_PASSWORD` | Migration/admin secret |
| `POSTGRES_DB` | Database name |
| `POSTGRES_APP_USER` | Least-privilege runtime identity |
| `POSTGRES_APP_PASSWORD` | Runtime database secret |
| `WEB_ORIGIN` | Exact HTTPS CORS origin |
| `DATABASE_URL` | Admin URL for migration and runtime URL for API |
| `SESSION_TTL_SECONDS` | Absolute session lifetime |

`VITE_` variables are browser-visible; never put passwords or private keys in them.

## Secrets and sessions

- Store secrets in an approved secret manager or protected pilot environment file.
- Never reuse development credentials.
- Production mode rejects development-only accounts and requires HTTPS `WEB_ORIGIN`.
- Sessions use HTTP-only, secure, strict-same-site cookies. The production cookie name is `__Host-yascai_session`.
- Rotate session and database secrets on compromise.
- Disable demo credentials and seed scripts in production. Both seed scripts require `NODE_ENV=development`.

## Database migration and rollback

Use `docker compose ... run --rm migrate` for a clean pilot migration. The migration service runs Prisma migrations and grants the runtime role DML-only privileges.

Before migration:

1. Take a custom-format backup.
2. Run `npm run db:validate` and migration status against the target.
3. Apply migrations during an approved maintenance window.
4. Run readiness and smoke checks.

Rollback:

- Application rollback: restore the previous immutable image and configuration.
- Schema rollback: do not use an automatic destructive reverse migration. Restore from the pre-migration backup into a separate database, validate, then switch only with management approval.

## Backup and restore

PowerShell:

```powershell
.\scripts\backup-db.ps1
.\scripts\restore-db.ps1 -BackupFile .\backups\<backup>.dump
```

The restore helper creates `yascai_restore` and does not replace the live database. It proves the backup can be read.

Pilot restore objectives:

- Test restore into an isolated database before each meaningful demo cycle.
- Record restore duration and validation owner.
- Keep encrypted backups off-host according to YASCAI policy.
- Define retention periods with Finance/IT/legal owners.

## HTTPS, reverse proxy and CORS

Terminate TLS at a reverse proxy or hosting gateway. The API validates exact `WEB_ORIGIN`; it does not allow wildcard CORS or trailing-slash origins. Forward the original scheme and host appropriately. Set HSTS, secure headers and an approved TLS version at the proxy.

## Logging and monitoring

- `/api/health` is liveness only.
- `/api/ready` is database readiness and returns 503 without database details.
- Business and authentication code may emit Nest application logs. A pilot operator must add centralized structured JSON ingestion and a correlation ID header before a real deployment.
- Monitor container health, restart counts, PostgreSQL disk/CPU/connections, API 5xx rate, session failures and outbox backlog.
- Use alerts for notification/outbox failures and failed migrations.
- Do not log passwords, cookies, CSRF tokens or database URLs.

## Attachments and reports

No production attachment object store is implemented. External evidence links and report artifacts are application fields or database records; adding durable object storage, malware scanning, encryption and lifecycle retention is a deployment decision.

Report schedule infrastructure is not claimed as a production scheduler. Verify owner, timezone, recipients and export content before enabling periodic reports.

## Hosting and data ownership

YASCAI must approve hosting location, network zoning, backup residency, administrator access and disaster recovery ownership. Ashwa Technologies must be included if YASCAI's Odoo environment will be read, integrated or replaced. The MVP is not a live Odoo migration, data extract or replacement claim.
