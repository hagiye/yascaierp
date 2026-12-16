# Migration replay and development database recovery

Date: 16 December 2026 (Africa/Nairobi).

## Scope and changes

This is the migration repair requested after the build repair was committed and pushed as `eff5695`. It restores the existing schema and test setup; it does not implement another business module.

- Removed one duplicate `CREATE UNIQUE INDEX` statement from the failed `20261130190000_attendance` migration. Its identifier, position in history and all other statements are retained. The inspected development database had a failed attendance record, not a successfully applied attendance migration.
- Reconciled Prisma metadata with the migrated database: UUID types for existing approval/completion IDs, exact tenant UUID defaults, mapped existing index/constraint names and existing CostRecord foreign-key actions. These changes avoid changing database constraints merely to satisfy the schema comparison.
- Added forward migration `202612160001_reconcile_warehouse_schema` for the seven warehouse tables already declared in Prisma. The reviewed delta contains table/index creation and restrictive foreign keys, without dropping existing objects or generating stock movements. No new warehouse API or UI is claimed.
- Added explicit DEMO/UNAPPROVED company/branch/department membership to isolated HTTP fixture users. Production authentication and permission rules were preserved. Added persisted authentication assertions for selected scope, forged company headers, missing membership and membership revocation.
- Made the database harness stop after migration/schema validation failure, avoiding misleading downstream failures against an incomplete schema.

## Fresh database evidence

The isolated harness now successfully applies all 30 migrations to an empty database, deploys again without duplicate effects, passes migration status and reports no difference between PostgreSQL and `schema.prisma`.

The full integration run completed with **23 passed, 3 failed out of 26 tests**, including the parent failure. The two failing leaf tests are listed below. Passing suites prove persisted order acceptance, stock reservation/issue, procurement and independent Finance approval, incoming QC, frozen manufacturing stages, mandatory QC holds, failure/rework/retest, final independent QA release, Store receipt, partial/full shipment, physical returns, forecast consumption, notifications, standalone accounting and relational/immutable-history constraints.

The latest authentication assertions were also executed separately in a newly migrated disposable database and passed, including missing/revoked membership and forged tenant selection.

## Backup, restore and local recovery

The target was verified as **development**, database `yascai` at `127.0.0.1:55432`, in the local `yascai-smarterp-postgres-1` container. No company or production database was used.

1. Inspected `_prisma_migrations`: attendance was the only unresolved failed migration. Its checksum matched the original duplicate-index script; `finished_at` was null and `applied_steps_count` was zero.
2. Inspected partial state: only `Employee` existed from the attendance tables, with its primary key and two unique indexes. The remaining attendance tables were absent.
3. Created a PostgreSQL custom-format backup and copied it to ignored local file `test-results/yascai-pre-migration-eff5695.dump` (467,774 bytes).
4. Restored that backup into a disposable database. Completed only the remaining attendance SQL, then ran Prisma `migrate resolve --applied 20261130190000_attendance`, `migrate deploy`, `migrate status` and `migrate diff --exit-code`.
5. Verified every original table's row count and digest of all original column values: **250 rows across 78 original tables were unchanged**. All 30 migrations were applied and schema drift was zero. The disposable restore database was dropped.
6. Repeated the tested recovery on the development database, with the same preconditions and before/after data checks. All original rows/values were preserved; migration status is now up to date with 30 successful migrations and zero schema drift.

This follows Prisma's documented [manual completion and resolve-as-applied recovery](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/patching-and-hotfixing). The failed history was resolved with the CLI, without resetting the database, deleting business rows, or directly rewriting migration checksums. This is a state-specific recovery: a different partial schema or already-successful attendance migration requires separate inspection before recovery commands are used.

## Checks

| Check | Actual result |
|---|---|
| Workspace typecheck | Passed |
| Workspace lint | Passed after removing an embedded BOM in the fixture import |
| Prisma schema validation | Passed |
| Configured development migration status | Passed: 30 migrations, up to date |
| Fresh migration replay, repeat deploy, schema comparison | Passed |
| Backup restore and recovery rehearsal | Passed; 250 original rows preserved |
| Development recovery and schema comparison | Passed; 250 original rows preserved |
| Database integration suite | 23 passed, 3 failed including parent; two leaf failures below |
| Latest persisted authentication regression | Passed in a separate disposable database |
| Workspace build | Passed on serialized rerun; an earlier concurrent run failed with host memory exhaustion. Existing dependency-annotation and bundle-size warnings remain |
| API unit tests | Pending final run |
| Frontend/shared test reruns | Not run in this milestone; no frontend/shared source changed. Previous build-repair results remain 81/81 and 36/36 |
| Browser end-to-end tests | Not run |

## Remaining defects

1. `reports-http.ts`: manual `POST /api/reports/run` returned **500**, expected **201**. Scheduling assertions later in that test were not reached. Report execution needs its own focused repair.
2. `attendance-http.ts`: an EMPLOYEE can call `GET /api/attendance/employees` and receives **200**, while the existing security regression expects **403**. The current service lists active employees for anyone with `attendance.read`. Restrict registry visibility and verify employee access in the next permissions repair; no expectation was weakened to make the suite pass.

The pg client also emitted a concurrent-query deprecation warning. No successful integration result is inferred for either failed leaf test. Real manufacturing specification approvals and business-owner checkpoints remain required. No production deployment occurred.
