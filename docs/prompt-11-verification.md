# Prompt 11 verification

Date: 28 November 2026 (Africa/Nairobi). Controlled released-goods transfer and Store receiving implemented before Prompt 12.

Changed: shared warehouse DTOs/tests, explicit Production/Store permissions and read-only Marketing stock access; API warehouse module/service and event policies; Prisma managed transfer marker and migration `202611280011_pre_delivery`; React transfer queue/request, Store receiving and lot/receipt/movement views, clients/tests/navigation; database warehouse HTTP checks; pre-delivery guide and README/model notes.

Transfer requests require a traceable QA-approved released batch and exact lot identity/quantity/unit. Requests do not create on-hand stock. Store receipt records actual quantity, discrepancies, location and time; locks and idempotency prevent duplicate/over-receipt. Immutable movements and receipts, stock balances, audit and persistent notifications commit together. Legacy transfers remain preserved and excluded from this controlled API.

| Command | Actual result |
| --- | --- |
| `npm run test:db -w @yascai/api` | 18 checks including parent passed; no failures/skips |
| `npm test` | API 6, web 55, shared 19: 80 passed; no failures/skips |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed all workspace/test types |
| `npm run build` | Passed |
| `npm run db:validate` | Passed |
| `npm run db:migrate` | Migration 11 applied locally |
| `npm run db:status` | Eleven migrations up to date |

Final heavy checks ran sequentially with process-local `NODE_OPTIONS=--max-old-space-size=768 --max-semi-space-size=8`. The earlier 512 MB compiler heap no longer fit the growing program; it was not counted as passing. Existing npm/pg/upstream build advisories remain non-failing.

Isolated PostgreSQL checks apply eleven migrations from empty, redeploy, check drift and clean up. Tests cover unreleased stock denial, Production/Store/Admin/Marketing/Dispatch authority, zero available stock before receipt, repeated requests/receipts, partial discrepancy reasons, competing receipts with one success/one conflict, exact balance/movement counts, append-only history, negative-stock protection and correct recipient notifications. UI/shared tests cover exact quantity payloads, actual receipt/discrepancy fields and read-only stock access.

Browser E2E, visual/accessibility audit and live proxy smoke were not run. No company deployment or existing ERP migration. Real specifications and business-owner reviews remain separate from isolated DEMO/UNAPPROVED fixtures. See [warehouse workflow and scope](pre-delivery.md).
