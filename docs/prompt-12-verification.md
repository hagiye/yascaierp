# Prompt 12 verification

Date: 28 November 2026 (Africa/Nairobi).

Implemented Dispatch shipment confirmation from actual Store receipts of QA-released batches, exact partial/full order fulfillment, printable delivery notes and controlled physical returns. Shared shipping contracts and permissions, API shipping module/service/eligibility, Prisma migration `202611280012_shipping`, React Shipping screens/client/tests and notification routes are included. Order detail merges immutable fulfillment events into its timeline. Material/procurement preparation remains available for outstanding items after partial shipment.

Actual verification so far:

| Check | Result |
| --- | --- |
| Isolated PostgreSQL suite | 19 checks passed; fresh migrations, redeployment, drift and actual authenticated HTTP workflows |
| API unit tests | 6 passed |
| Web tests | 59 passed |
| Shared tests | 21 passed on retry with one worker |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed all workspace and test types |
| `npm run build` | Passed |
| `npm run db:validate` | Passed |
| `npm run db:migrate` | Migration 12 applied locally |
| `npm run db:status` | All twelve migrations up to date |

The initial shared run failed because esbuild exhausted host memory; it is not counted as passing. Shared tests now use one worker to bound memory. Final checks use process-local `NODE_OPTIONS=--max-old-space-size=1024 --max-semi-space-size=8`.

Database checks prove receipt/release dependency, unauthorized and injected-state denial, duplicate/concurrent confirmations, partial/full fulfillment, exact stock/movement totals, remaining-item material preparation, immutable documents and order evidence, Dispatch return request without stock restoration, Store physical return of every original quantity to its original location, idempotent restoration and subsequent reshipment. Legacy shipment records remain preserved outside managed endpoints.

Delivery notes use browser printing. Partial physical returns and commercial credit/accounting documents are outside this milestone. Browser E2E, visual/accessibility audit and live proxy smoke have not run. No production deployment or existing ERP migration.

Required Prompt 12 checkpoint remains pending actual Marketing, Production, Store and Dispatch review of the completed order-to-shipment process. DEMO/UNAPPROVED isolated fixtures do not provide business approval. See [shipping workflow](shipping.md).
