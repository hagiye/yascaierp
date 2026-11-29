# Prompt 04 verification

Date: 26 November 2026 (Africa/Nairobi). Scope stops at product definitions and the required business review checkpoint.

## Changed files

- `packages/shared/src/catalog.ts` and tests: strict catalog/definition/action DTOs, Decimal string validation, qualitative/quantitative criteria and reviewer role constraints. Shared auth policy adds catalog read/author/specialist-review permissions.
- `apps/api/src/catalog/*`: catalog APIs, per-product version serialization, idempotency, dual approval/rejection, immutable review evidence, audit/outbox events, dependency validation, reusable production eligibility checks and explicit demo fixtures.
- Prisma schema/new fourth migration: stage-specific QC code families, demo-material flag, DefinitionReview and approval/content/live-use database protections. Prior migrations are unchanged.
- `apps/api/scripts/seed-catalog.ts` and API/root scripts: local-only idempotent demo catalog seed; existing credentials preserved.
- Frontend Catalog viewer, API client, App routes, CSS and tests: six-product cards, product creation, historical version selectors, BOM/stage/QC tables, linked criteria, cloning, sign-off controls and history.
- Database test helper and existing schema suite: authenticated HTTP tests plus persisted constraints and direct bypass attempts. `scripts/catalog-smoke.mjs` adds live proxy checks without printing credentials.
- README, data-model extension, product-definitions guide/checkpoint and this report.

## Actual commands and results

| Command | Result |
| --- | --- |
| `docker compose ps` | Local PostgreSQL healthy on 127.0.0.1:55432 |
| `prisma format`, `npm run db:generate` | Passed with pinned Prisma 7.10.1 |
| `npm run lint` | Passed with zero warnings/errors, including the live catalog smoke script |
| `npm run typecheck` | Passed, including API tests/seed scripts and frontend tests |
| `npm test` | Passed: API 5, web 16, shared 5; 26 total, zero failures/skips |
| `npm run test -w @yascai/web` | Passed: 16 tests |
| `npm run build` | Passed shared/API/web; unchanged upstream Zod annotation warnings |
| `npm run test:db` | Passed twice: 11 Node passes (10 subtests plus parent), zero failures/skips; latest run includes demo-material and concurrent-approval checks |
| `npm run db:validate`, `db:migrate`, `db:status` | Passed; fourth migration applied locally, all four migrations up to date |
| `npm run seed:catalog` twice | Passed; database confirms 6 products, 6 BOMs, 6 templates, 48 stages, 54 QC versions, 1 demo material and 0 sign-off records |
| Live catalog/auth/health smoke checks | `test:catalog-smoke`, `test:auth-smoke`, `test:smoke` all passed through the running Vite proxy |

The database suite migrates from empty, redeploys idempotently and detects no representable schema drift. It verifies all six routes/stage counts; duplicate-safe seeding; independent BOM, QC-family and template versions; preserved original links; concurrent clone numbering and concurrent department approvals; API role/CSRF enforcement; status and cross-product rejection; request-key replay/conflict; two-person sign-off; rejection history; Decimal criteria; approved-content immutability; pending QC dependency rejection; demo-material rejection; eligible selection and direct demo-batch start rejection. Existing authentication and prior schema/partial-shipment integrity tests remain passing. Synthetic non-demo flags used to exercise positive approvals exist only in the disposable test database; fixture names/evidence are DEMO/UNAPPROVED and never seeded into development/company systems.

Frontend tests cover six catalog cards, product drilldown, exact quantities, stage-to-QC navigation, historical version selection, demo notices, action reasons/CSRF/request keys, role-specific sign-off actions, read-only access and backend failures. Shared tests reject floats, excessive precision, unknown status injection, incomplete criteria and Production QC reviewer assignment.

Initial checks found a missing demo-seed array type and test helper type issues; these were fixed. One frontend assertion expected a method as an isolated text node despite its table cell also containing sampling text; the corrected accessible cell assertion passes. No QC or manufacturing gate failure was ignored.

## Scope and business approval

Required checkpoint: YASCAI QA and Production must confirm actual approved SOPs, recipes, methods, applicability and acceptance limits. **Not signed off.** All local demo definitions remain unapproved and cannot authorize production. No company-system deployment or existing ERP migration. Prompt 05 was not started.

UI includes the requested viewers, new product creation, cloning and review controls; full structured BOM/QC content editors are not included. Complete new definitions can be authored via validated APIs. Browser automation/visual accessibility audit and actual business workflow execution were not run. No software blocker remains for Prompt 04. The local API was restarted with the tested build and Vite is still running at http://127.0.0.1:5173/products. Temporary test databases were confirmed removed. Production-mode catalog seeding was explicitly tested and rejected before database access. Existing development credentials were preserved. The final frontend build also verifies the My Work card correctly labels the catalog as available.
