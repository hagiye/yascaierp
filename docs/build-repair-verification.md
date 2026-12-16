# First-priority build repair

Date: 16 December 2026 (Africa/Nairobi).

## Scope and reproduced failures

This is the focused build-repair milestone requested after the ERP assessment, following the playbook's emergency-fix workflow. It does not implement the next business milestone or complete company isolation across the ERP.

Before repair, direct TypeScript checks reproduced nine API TS2554 errors: stage QC and final QA called `ManufacturingService.lock` without its required tenant scope. Twelve frontend test fixtures also produced TS2739 errors because their typed sessions lacked `memberships` and `activeScope`.

## Changes

- [Scope validation](../apps/api/src/auth/tenant.ts) now provides a shared company/branch/department ownership filter and rejects incomplete scopes.
- [QC controller](../apps/api/src/quality/quality.module.ts) and [service](../apps/api/src/quality/quality.service.ts) propagate authenticated scope into the stage queue, inspection detail, measurements, reviews, dispositions and rework. All four commands pass scope to the existing transactional batch lock.
- [QA controller](../apps/api/src/release/release.module.ts) and [service](../apps/api/src/release/release.service.ts) scope batch/final-inspection queues, inspection evidence, release dossiers and all five commands. Nested stage/final inspection reads keep the same scope. Missing scope cannot fall back to an unfiltered dossier.
- QC/QA idempotency hashes include company/branch/department IDs, rejecting replay of a key under another scope.
- Twelve frontend test files add explicit empty memberships and null active scope to their mocked sessions: App, Catalog, Forecasting, Manufacturing, Materials, Notifications, Orders, PreDelivery, Purchasing, Quality, Release and Shipping. Production session schemas and permission rules were not relaxed.
- [Nine regression tests](../apps/api/test/quality-scope.test.ts) cover incomplete scopes, scoped queues, foreign company/branch/department details, all nine scoped command locks, independent approval authority, incomplete mandatory QC, idempotent replay isolation and all fifteen HTTP routes with permission guards.

No schema or migration files were changed by this repair. Existing unrelated working-tree edits were preserved.

## Actual verification

| Command | Working directory | Result |
|---|---|---|
| `npm run lint` | Repository root | Passed, zero warnings |
| `npm run typecheck` | Repository root | Passed across all workspaces, including API tests |
| `node node_modules/typescript/bin/tsc -p apps/api/tsconfig.test.json` | Repository root | Passed again after the final scope guard and regression test were added |
| `node node_modules/eslint/bin/eslint.js apps/api/src/auth/tenant.ts apps/api/src/quality apps/api/src/release apps/api/test/quality-scope.test.ts --max-warnings 0` | Repository root | Passed after the final changes |
| `node ../../node_modules/tsx/dist/cli.mjs --tsconfig tsconfig.test.json --test test/*.test.ts` | `apps/api` | Passed: 84/84, including the nine new tests |
| `node ../../node_modules/vitest/vitest.mjs run` | `apps/web` | Passed: 81/81 in 15 files; 197.46 seconds |
| `node ../../node_modules/vitest/vitest.mjs run` | `packages/shared` | Passed: 36/36 in 18 files |
| `npm run build` | Repository root | Passed: shared, Prisma generation, API and web |
| `node ../../node_modules/prisma/build/index.js validate` | `apps/api` | Passed |
| `git diff --check` | Repository root | Passed |
| `npm run db:status` | Repository root | Failed status check: nine existing migrations pending on the configured local database |
| `node ../../node_modules/tsx/dist/cli.mjs --tsconfig tsconfig.test.json --test test/database/schema.test.ts` | `apps/api` | Failed: 1 passed, 18 failed including parent/cascading failures; migration blocker below |
| Browser end-to-end tests | — | Not run; clean database migration replay failed |

The notification retry unit test intentionally logs a failed delivery before proving recovery. Build warnings concern dependency PURE annotations and the existing web bundle exceeding 500 kB. npm also warns about the existing `always-auth` configuration. None failed the successful checks above.

## Database blocker

PostgreSQL was reachable during this repair. The integration harness created a random `yascai_schema_test_*` database and attempted the existing 29 migrations from empty. Migration `20261130190000_attendance` failed with Prisma P3018 / PostgreSQL 42P07 because it contains two identical `CREATE UNIQUE INDEX "Employee_userId_key" ON "Employee"("userId")` statements on consecutive lines.

Later schema/HTTP failures followed against that incomplete schema, including missing tenant and expiry columns. They do not establish successful database-backed QC, QA, stock or concurrency behavior. The harness's finally block disconnects and drops its random database; it does not migrate or replace the configured application database.

The configured local database reports these nine pending migrations:

1. `202612010001_standalone_accounting`
2. `202612020001_actual_costing`
3. `202612040001_shelf_life`
4. `202612040002_purchasing_controls`
5. `202612050001_customer_care`
6. `202612070001_quality_management`
7. `202612070002_equipment_maintenance`
8. `202612070003_sales_hr_extensions`
9. `202612080001_stage1_foundation`

No migration was applied to that database. Historical migrations were preserved. Migration-history reconciliation and a clean replay are the next database repair before claiming end-to-end readiness.

## Remaining limits

QC/QA scope filtering follows the current exact company/branch/department ownership policy. Broader company isolation and cross-department membership policy still require their own milestone. Dashboard and MRP calculation fixes remain outstanding.

Pre-repair QC/QA requests used hashes without tenant IDs. Reusing their old keys now conflicts; inspect the recorded outcome before issuing a new command. This repair provides no stock, QC or QA override.

All tests use DEMO/UNAPPROVED evidence or mocks. Database-backed approval/concurrency proof, real specification approval and the playbook's business-owner checkpoints remain required. Nothing was deployed to company systems.
