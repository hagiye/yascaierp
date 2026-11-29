# Prompt 13 verification

Date: 28 November 2026 (Africa/Nairobi).

Implemented seven linked forecast/demand models and migration `202611280013_forecasting`; shared schemas, calendar helper and tests; Marketing authorization; forecasting API/module/service and transactional order consumption; repeatable-read immutable demand snapshots; reliable forecast notifications and safe links; React Forecasting grid, forms, review/history, baseline and snapshot views; API/database/shared/UI tests and documentation.

| Command | Actual result |
| --- | --- |
| `npm run test:db -w @yascai/api` | 20 checks passed, no failures/skips; final expanded suite |
| API unit tests in `npm test` | 6 passed |
| Web/shared tests, lint/types/build, schema/local migration checks | Final sequential run in progress |

Database checks apply thirteen migrations from empty, redeploy and check drift. Actual authenticated HTTP tests prove draft exclusion, Marketing-only writing/review, matching already-confirmed order backfill, idempotent concurrent confirmation, exact decimal consumption/residuals, revisions and delivery-date history, optimistic versions, overlapping reviewed periods denied, consumed periods immovable, overconsumption clamped at zero residual, rejected revisions retaining the prior reviewed version, reviewed zero withdrawals retaining consumption, immutable demand snapshots/history and notification linkage. A baseline test uses real API-created order history and a controlled future clock solely for the direct baseline read; it proves the three-period mean and confidence without fabricating persisted historical confirmations. Insufficient history returns no suggested quantity.

Heavy checks run sequentially with process-local `NODE_OPTIONS=--max-old-space-size=768 --max-semi-space-size=1`. Earlier native allocation failures under host memory pressure were not counted as passes. A smaller semi-space allowed API type checks to complete; unused search import/state in the concurrently changed app shell were removed without changing the visible shell.

Browser E2E, visual/accessibility audit and live proxy smoke have not run. Local fixtures are DEMO/UNAPPROVED and do not authorize commercial demand, production, purchasing or migration of the existing ERP. Business-owner checkpoints remain pending actual sign-off. See [forecasting rules](forecasting.md).
