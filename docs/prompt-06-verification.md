# Prompt 06 verification

Date: 27 November 2026 (Africa/Nairobi). Scope stops at material demand, warehouse availability, planned allocation, reservation and issue. Prompt 07 was not started.

## Changed files

- `packages/shared/src/materials.ts`, `materials.test.ts`, `index.ts`: strict request/allocation/reservation/issue DTOs and validated availability, shortage, request and movement views.
- `packages/shared/src/auth.ts`: Production demand/allocation permissions and Store-only reservation/issue permissions. Admin remains read-only for stock.
- `packages/shared/src/catalog.ts`, `orders.ts`: malformed decimal validation now fails normally instead of throwing; notification destinations allow exact material-request links alongside order links.
- `apps/api/src/materials/{materials.module,materials.service,calculation,incoming}.ts`: authenticated APIs, Decimal BOM explosion with yield/conversions, frozen snapshots, planned batch material allocation, incoming evidence checks, locked reservation/issue transactions and persisted read models.
- `apps/api/src/app.module.ts`, `catalog/validation.ts`, `orders/notifications.ts`: module registration, explicit compatible BOM conversions, material event delivery/retry and recipient access.
- Prisma schema and migration `202611270006_material_allocation`: unique demand per source item, optional legacy-compatible allocation links, frozen demand/snapshots and unique issue-per-reservation protection. Earlier migrations were preserved.
- `apps/web/src/Materials.tsx`, `materials-api.ts`, `Materials.test.tsx`: material request entry/detail, approved allocation selection, availability, shortage queue, reservations/issues and immutable movement views.
- `apps/web/src/{App,Auth,OrderNotifications}.tsx`, `App.test.tsx`: navigation/workspace availability, authorized notification queries and workflow notification labels.
- `apps/web/vitest.config.ts`, `tsconfig.json`: one JSDOM worker to limit contention, with configuration included in typechecking. No automatic retries or disabled tests.
- `apps/api/test/materials.test.ts`, `test/database/materials-http.ts`, `schema.test.ts`, `orders-http.ts`: arithmetic and authenticated persisted workflow tests; notification ownership expectation updated for QC's material-read access.
- README, data model, `docs/materials.md` and this report.

## Final executed checks

| Command | Actual result |
| --- | --- |
| `npm test` | Passed: API 6, web 32, shared 10; 48 total, zero failures/skips |
| `npm run test:db -w @yascai/api` | Passed: 13 Node checks including parent, zero failures/skips |
| `npm run lint` | Passed |
| `npm run typecheck --workspaces --if-present` | Passed API source/test types, web source/tests/config and shared |
| `npm run build` | Passed shared generation/build, Prisma generation, API and web |
| `npm run db:validate` | Passed |
| `npm run db:migrate` | Applied migration 06 to local `yascai` at 127.0.0.1:55432 |
| `npm run db:status` | All six migrations up to date |

The disposable database suite applies all six migrations from empty, redeploys idempotently and checks representable Prisma schema drift. It cleans up its random database. No company system or production database was deployed or migrated.

Database tests prove accepted-order and approved-BOM dependencies; output/material unit conversion and yield arithmetic; immutable demand despite subsequent conversion changes; one request per item and replay-safe operations; approved planned batch snapshots; role and CSRF protection through real sessions; rejection of malformed quantities, quarantine, missing/pending/failed QC and false PASS values outside limits; insufficient stock and excessive demand rejection; simultaneous competing reservations returning one success and one conflict; shortage stock counted only once; quarantine after reservation blocking issue and uncovering demand; duplicate issue requests producing one deduction/movement; append-only history; recipient material links; and transactional rollback/retry when notification insertion fails. Prior order/auth/catalog and relational integrity suites also pass.

Frontend tests cover warehouse/shortage navigation, accepted-item/BOM selection, exact decimal reservation payloads, QC lot filtering, planned allocation, issue reasons and movement display, permissions and error recovery. Shared tests cover strict input boundaries, roles and safe material notification paths. Synthetic approved specifications, receipts and QC evidence exist only in the isolated test database, explicitly named DEMO/UNAPPROVED. No approved fixture was seeded into development or company data.

## Findings corrected during verification

An initial arithmetic fixture expected truncation rather than the specified upward rounding, and a new actor fixture omitted the required active flag; both were corrected. A malformed `NaN` decimal exposed an existing shared refinement that threw during `safeParse`; schema piping now validates syntax before BigInt checks, with direct API regression coverage. Material notifications initially failed the older order-only link schema; explicit safe material paths and regression coverage fixed it. Parallel JSDOM workers intermittently exceeded existing async/test deadlines on this host; the final run uses one worker and all assertions remain enabled.

Non-failing warnings remain: local npm `always-auth` configuration, upstream Zod/Rollup annotations, and a pg driver deprecation about queued queries seen during concurrent integration tests. No warning was counted as a failed check or silently suppressed.

## Limits and remaining approvals

One full-item planned allocation batch is supported. Execution initialization and batch splitting remain Prompt 08. Incoming receipt/QC authoring remains Prompt 07; no release/force-pass endpoint was added. Cancellation, reversal and return actions are not implemented. Immediate stock shortages are derived from persisted demand; time-phased receipts/MRP remain Prompt 14. See [workflow and API scope](materials.md).

Browser E2E/visual/accessibility auditing and a live Vite-proxy smoke session were not run. Software checks above pass; actual QA/Production sign-off for real specifications remains outstanding, and demo definitions cannot authorize real allocation/production. No production deployment or existing ERP replacement/migration is authorized by this work.
