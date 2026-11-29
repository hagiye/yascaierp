# Prompt 02 verification

Date: 26 November 2026 (Africa/Nairobi). Scope: persistence schema and migrations only.

## Changes

- `apps/api/prisma/schema.prisma`: 46 related models, six product categories, role/state enums, UUIDs, Decimal values, timestamp types, restrictive foreign keys, unique references/idempotency keys and indexes.
- `apps/api/prisma/migrations/migration_lock.toml` and two versioned migrations: initial business schema and PostgreSQL integrity/history guards.
- `apps/api/test/database/schema.test.ts`: isolated empty-database migration, relational integrity, immutable history and partial-shipment tests using pg and generated Prisma client.
- `apps/api/tsconfig.test.json`, API/root package scripts: explicit `npm run test:db` and static checking of API tests.
- `docs/data-model.md`, README: relationships, actual guarantees, later service responsibilities and local commands.

## Executed checks

| Command | Result |
| --- | --- |
| `docker compose up -d --wait postgres` | Passed with Docker access; local service healthy on 127.0.0.1:55432 |
| `npm exec -w @yascai/api -- prisma format` | Passed |
| `npm run db:validate` | Passed |
| `npm run db:generate` | Passed with Prisma 7.10.1 |
| `npm run test:db` | Passed: 8 database subtests plus parent test (9 Node test-runner passes), zero failures/skips |
| `npm run db:migrate` | Both versioned migrations applied successfully to local development database |
| `npm run db:status` | Passed; 2 migrations, database schema up to date |
| `npm run lint` | Passed, zero warnings/errors |
| `npm run typecheck` | Passed for all workspaces, including API test files |
| `npm test` | Passed: API 3, frontend 3, shared 1; 7 total, zero failures/skips |
| `npm run build` | Passed for shared, API and frontend; two existing upstream Zod comment-annotation warnings |

Database tests prove empty-database deployment, repeat deployment, Prisma drift comparison, exact Decimal storage/arithmetic, multiple order items and batches, partial shipments traced through actual receipt/lot/release/batch, restrictive foreign keys and duplicate keys, cross-parent mismatch rejection, negative/nonfinite quantities and inconsistent QC subjects, immutable failed/retest evidence and stock/audit history, incoming-QC/procurement links and mutable outbox retry state with immutable event facts. The temporary database is removed in a finally block; no business fixtures are seeded into the development database.

An initial migration-lock read failed because Windows PowerShell wrote a UTF-8 BOM; the lock file was corrected before migrations were applied. The first isolated run then found an out-of-schema unique index during drift checking; the unique key was added to Prisma and migrations regenerated before development deployment. The successful run has no drift and all integrity checks pass. One intermediate shell edit failed to parse; the intended SQL edit was applied directly and verified by the successful migration run.

Database/Docker operations needed tool escalation for access to local services. No production deployment, existing-ERP migration or business workflow endpoint was introduced. Browser testing and full workflow/authorization/concurrency tests were not run; those actions are not implemented in Prompt 02. See data-model.md for the distinction between database guarantees and future NestJS gates.
