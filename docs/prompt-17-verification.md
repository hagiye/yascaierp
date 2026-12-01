# Prompt 17 verification

Date: 29 November 2026 (Africa/Nairobi).

## Implemented

- Central typed notification event/policy catalog for existing business modules and planning alerts.
- Existing transactional delivery/outbox extended to include planning events, missing-recipient retries, role/permission rechecks, deduplication and scheduled alert detection.
- Persistent acknowledgement deadlines, preferences, immutable actor/activity history and durable one-time GENERAL_MANAGER escalation. Existing notices are not assigned retroactive deadlines.
- Authenticated, recipient-scoped notification API with server search, filters, pagination and authorized source snapshot views. Existing bell API remains compatible.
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
| `npm run typecheck` | Passed for every workspace after source-link and source-view fixes using `NODE_OPTIONS=--max-old-space-size=1536`; initial individual attempts without the heap setting terminated with allocation failure |
| `npm run typecheck -w @yascai/web` | Passed using the same heap setting; initial attempt terminated with allocation failure |
| `npm run lint` | Passed again after all source-link fixes, zero warnings |
| `npm test -w @yascai/api` / final `npm test` | Intermediate 17 passed; subsequent run 18/19 passed (new bell compatibility test used an unsupported link). Corrected to actual planning source links and expanded link/source regression coverage; final root run: all 20 API tests passed |
| `npm exec -w @yascai/web -- vitest run src/Notifications.test.tsx` | Initial 5 passed; final root suite includes all 8 notification/source/planning-link tests passing |
| `npm test -w @yascai/web` / final `npm test` | Final root run: all 71 passed across 13 files, including 8 notification/planning-link tests. Earlier run: 67/68 passed with a Materials wait timeout; isolated rerun passed 68/68 before the final source-link tests were added. Existing tests/timeouts were unchanged |
| `npm test -w @yascai/shared` / final `npm test` | Final root run: all 24 passed across 13 files |
| `npm run build` | Passed again after all source-link fixes for shared, API and web. Non-blocking Vite large-bundle (618.92 kB) and Zod annotation warnings remain |
| `docker info --format '{{.ServerVersion}}'` | Failed: Docker engine pipe absent; Docker configuration access also denied |
| `npm run db:status` | Failed: local schema engine/database unavailable |
| `npm run test:db -w @yascai/api` | Failed before fixture database creation: `ECONNREFUSED 127.0.0.1:55432` |
| `npm run db:migrate` | Not run: PostgreSQL connection refused; no migration deployed |
| Empty-database migration/roundtrip | Not reached: the isolated integration suite failed before creating its test database |
| Browser E2E/visual audit | Not run: no browser automation connection and no local database |

## Test scope and limitations

API unit tests exercise critical policy coverage, multi-role recipient deduplication, missing department retry, normal-only muting, persisted retry after injected delivery failure, recipient scope, unknown-event rejection, alert deduplication, idempotent acknowledgement, unauthorized recipient attempts, durable one-time escalation, the report owner hook, persisted-source alert scanning and strict legacy bell compatibility. UI tests exercise API-backed records, source links/deadlines/history, filters/pagination, CSRF acknowledgement/cache refresh, errors/retry and preferences.

The isolated PostgreSQL suite now includes HTTP recipient/role revocation/CSRF checks, preferences, concurrent acknowledgement/escalation, immutable activity and alert deduplication. These new database tests and existing transactional rollback/retry tests were not executed because connection failed before migrations. Unit doubles do not prove real PostgreSQL locking or migration execution. The delivery ERROR log during unit tests is intentional injected failure, followed by a verified retry.

The worker uses the latest saved planning snapshot. Old alerts are retained as evidence and their source links open the exact saved planning evidence or current business record, as appropriate. Operational notification deadlines and pilot scan bounds are documented in `notifications.md`. Report scheduling/readiness production remains Prompt 18. No production deployment or company-system access occurred. Stop at Prompt 17.

## Changed files

- Shared notification schemas, strict legacy bell link validation, exports and link tests.
- Prisma schema and `20261128170000_notifications` migration.
- API notification policy, service/controller and OrdersModule registration.
- Existing Materials and Forecasting event producers (plus a const-only lint repair in Forecasting).
- React Notification center/API/tests, shell route, bell link and notification styles. Removed the static notification example page from EnterpriseUI; made its planning date defaults stable to satisfy the existing lint rule and added exact run/plan URL selection for notification deep links.
- API unit/database notification tests and isolated database-suite registration.
- README, notification guide and this verification record.
