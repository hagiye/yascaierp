# Prompt 07 verification

Date: 28 November 2026 (Africa/Nairobi). Software scope: procurement, import lead-time assumptions, independent Finance budget decisions, partial receiving and incoming QC release. Prompt 08 was not started.

## Implementation and completion changes

The existing Prompt 07 implementation was inspected and verified rather than replaced:

- `apps/api/src/procurement/{procurement.module,procurement.service,incoming.service,common}.ts`: authenticated supplier, linked purchase, Finance, receipt, incoming-specification and inspection APIs; Decimal budgets; locked transactions; frozen checks; audit and notification events.
- `apps/api/prisma/schema.prisma` and `migrations/202611270007_procurement_receiving/migration.sql`: managed purchase state/version, frozen incoming specification relation, incoming attempt uniqueness and database approval/receipt/release guards. Applied the previously pending migration to the local development database. Earlier migrations were preserved.
- `packages/shared/src/{procurement,auth,orders,index}.ts`: strict shared DTOs, explicit permissions and safe linked notification destinations.
- `apps/web/src/{Procurement,IncomingQC}.tsx`, `procurement-api.ts`, `business-time.ts`, and workspace/navigation integration: purchase entry/detail, Finance inbox, receipts, specification reviews and frozen incoming measurements. Local forms use Africa/Nairobi times.
- `apps/api/src/orders/notifications.ts` and application module integration: transactional procurement/incoming events, recipient filtering, deduplication and persisted retry.
- Existing shared procurement tests, web `Purchasing.test.tsx`, and authenticated database `procurement-http.ts` are included in the executed suites.

Completion work in this session added database/API regression assertions in `apps/api/test/database/procurement-http.ts`, created `docs/procurement.md` and this report, and updated README and the data-model guide. The added assertions reject non-Finance database approval, approval of the wrong amount/currency, reservation of uninspected/failed/unreviewed stock, and shortage reduction from receipt or unreviewed passing measurements.

## Executed checks

| Command | Actual result |
| --- | --- |
| `npm test` | Passed: API 6, web 40, shared 12; 58 tests, zero failures/skips |
| `npm run test:db -w @yascai/api` | Passed twice; final run includes added regressions, 14 Node checks including parent, zero failures/skips |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed all workspaces, including API test types |
| `npm run build` | Passed shared, Prisma generation, API and web |
| `npm run db:validate` | Passed |
| `npm run db:migrate` | Applied `202611270007_procurement_receiving` to local `yascai` at 127.0.0.1:55432 |
| `npm run db:status` | Passed; all seven migrations up to date |

The isolated PostgreSQL suite creates a random local database, applies all seven migrations from empty, redeploys idempotently, checks Prisma schema drift, and removes its database in cleanup. It preserves the configured development database and contains synthetic DEMO/UNAPPROVED records only. No fixture approvals or business transactions were seeded into company or development business data by these tests.

## Proven behavior

Direct authenticated HTTP and database tests cover separate Finance authority (including ADMIN denial and combined-role self-approval denial), exact landed budget/currency, rejected/pending purchase blocks, state injection, CSRF, idempotency and changed-key-content conflicts. Concurrent approvals produce one decision; notification insertion failure rolls the decision and event back for a retry. Store sees operational details without financial fields.

Tests exercise shortage-linked demand, approved purchase references, partial and concurrent receipts, over-receipt prevention, duplicate receipt protection, frozen incoming criteria, independent QA/Production specification approval and version preservation. Unapproved/demo specifications cannot authorize receipt. Stock starts quarantined; incomplete or injected QC results fail validation, Production/Admin cannot inspect, and passing measurements alone cannot release or reserve stock. Failed review preserves evidence and creates a blocking nonconformity. A reviewed passing lot reduces usable shortage and can be reserved/issued through existing Store APIs. Budget, QC and stock history remain immutable, with linked persistent notifications.

Frontend tests cover exact decimal/lead-time submission, Finance rejection, partial receipt without financial disclosure, measurement then explicit review, failed evidence visibility, combined Production/QC restrictions, demo boundaries and actionable errors. Shared tests cover strict inputs, invalid numeric values, permission boundaries and notification paths.

## Remaining review and limits

No software verification blocker remains in the checks above. The required **Store/Procurement/Finance business-owner checkpoint is awaiting actual review**, with walkthrough and decisions documented in [procurement.md](procurement.md). Real incoming methods/limits still require YASCAI QA and Production sign-off. Test approvals are not business approvals.

Browser E2E, visual/accessibility audits and a live Vite-proxy smoke session were not run. UI tests use JSDOM and API tests use real NestJS/PostgreSQL sessions. Alternate receipt units, returns/corrections, cancellation, failed-lot disposition/retest and external purchasing/payments remain outside this milestone; quarantined failed quantities remain blocked and committed. The UI submits one purchase line or one new specification check at a time; APIs support multiple. See the workflow guide for scope details.

Non-failing warnings: local npm `always-auth` configuration, upstream Zod/Rollup annotation warnings, and pg's concurrent-query deprecation during integration tests. No dependencies were changed for these warnings. No production deployment, company-system migration or existing ERP replacement was performed. Stop at Prompt 07.
