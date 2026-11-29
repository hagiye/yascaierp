# Prompt 17 verification

Date: 29 November 2026 (Africa/Nairobi).

## Implemented

- Central typed notification event/policy catalog for existing business modules and planning alerts.
- Existing transactional delivery/outbox extended to include planning events, missing-recipient retries, role/permission rechecks, deduplication and scheduled alert detection.
- Persistent acknowledgement deadlines, preferences, immutable actor/activity history and durable one-time GENERAL_MANAGER escalation.
- Authenticated, recipient-scoped notification API with server search, filters and pagination. Existing bell API remains compatible.
- Notification center connected to persisted data, read/acknowledge controls, history, source links, preferences, polling and error/empty states.
- Transactional current material-shortage alerts and worker snapshot/deadline/import/capacity/delivery alerts.
- Internal owner-addressed REPORT_READY producer hook for the separate Prompt 18 report implementation.
- Additive migration and backfill of existing notification metadata. No dependencies added.

## Actual verification

| Command/check | Actual result |
| --- | --- |
| `npm run db:validate` | Passed |
| `npm run db:generate` | Passed; also regenerated during build |
| `npm run build -w @yascai/shared` | Passed |
| `npm run typecheck -w @yascai/api` | Passed using `NODE_OPTIONS=--max-old-space-size=1536`; initial unrestricted-memory attempt terminated with allocation failure |
| `npm run typecheck -w @yascai/web` | Passed using the same heap setting; initial attempt terminated with allocation failure |
| `npm run lint` | Passed, zero warnings; final check pending |
| `npm test -w @yascai/api` | 17 passed before final alert-scan test addition; final run pending |
| `npm exec -w @yascai/web -- vitest run src/Notifications.test.tsx` | 5 passed |
| `npm test -w @yascai/web` | Initial full run: 67 passed, 1 failed (existing Materials test timed out awaiting Warehouse availability while mocked page was loading). Isolated full rerun: all 68 passed across 13 files; tests/timeouts unchanged |
| `npm test -w @yascai/shared` | 23 passed across 12 files |
| `npm run build` | Passed for shared, API and web. Vite emitted existing large-bundle and Zod annotation warnings |
| `docker info --format '{{.ServerVersion}}'` | Failed: Docker engine pipe absent; Docker configuration access also denied |
| `npm run db:status` | Failed: local schema engine/database unavailable |
| `npm run test:db -w @yascai/api` | Failed before fixture database creation: `ECONNREFUSED 127.0.0.1:55432` |
| Migration deployment/empty-database roundtrip | Not run successfully: PostgreSQL unavailable |
| Browser E2E/visual audit | Not run: no browser automation connection and no local database |

## Test scope and limitations

API unit tests exercise critical policy coverage, multi-role recipient deduplication, missing department retry, normal-only muting, persisted retry after injected delivery failure, recipient scope, unknown-event rejection, alert deduplication, idempotent acknowledgement, unauthorized recipient attempts, durable one-time escalation the report owner hook, persisted-source alert scanning and strict legacy bell compatibility. UI tests exercise API-backed records, source links/deadlines/history, filters/pagination, CSRF acknowledgement/cache refresh, errors/retry and preferences.

The isolated PostgreSQL suite now includes HTTP recipient/role revocation/CSRF checks, preferences, concurrent acknowledgement/escalation, immutable activity and alert deduplication. These new database tests and existing transactional rollback/retry tests were not executed because connection failed before migrations. Unit doubles do not prove real PostgreSQL locking or migration execution.

The worker uses the latest saved planning snapshot. Old alerts are retained as evidence and their source links show current status. Operational notification deadlines and pilot scan bounds are documented in `notifications.md`. Report scheduling/readiness production remains Prompt 18. No production deployment or company-system access occurred. Stop at Prompt 17.

## Changed files

- Shared notification schemas and exports.
- Prisma schema and `20261128170000_notifications` migration.
- API notification policy, service/controller and OrdersModule registration.
- Existing Materials and Forecasting event producers (plus a const-only lint repair in Forecasting).
- React Notification center/API/tests, shell route, bell link and notification styles. Removed the static notification example page from EnterpriseUI; made its planning date defaults stable to satisfy the existing lint rule.
- API unit/database notification tests and isolated database-suite registration.
- README, notification guide and this verification record.
