# Prompt 17: Workflow notifications

Notifications are persisted with the business transition in the same PostgreSQL transaction. The shared catalog in `apps/api/src/orders/notification-policy.ts` is authoritative for recipients, department, priority, permission checks and acknowledgement deadlines. Callers cannot add recipients by supplying a role list. Unknown events fail explicitly.

## Delivery and authorization

- An event is retained in the transactional outbox. Active authorized recipients receive one notification per event even when they hold multiple matching roles. Production excludes development accounts.
- A missing role recipient keeps the event pending. A delivery exception during a business transition rolls back that transition; retrying its request key is safe. A worker delivery failure records FAILED and retains the event for retry. Attempts, next attempt and errors are persisted.
- The worker runs at API startup and every 30 seconds. PostgreSQL row locks with SKIP LOCKED prevent duplicate workers from delivering or escalating the same event concurrently. Unique recipient/event keys protect replay.
- List, read and acknowledge queries always require the authenticated recipient ID, a current assigned recipient role, and a relevant current module permission. ADMIN does not receive other people's notifications. Existing legacy bell routes remain supported, including validated planning and private source links.
- Read and acknowledged are distinct states. Acknowledgement also marks read, records append-only actor/timestamp history and is idempotent under concurrent requests. It never approves a purchase, resolves a nonconformity, passes QC or releases a batch.
- High/critical alerts and approval requests cannot be muted. Preferences suppress future NORMAL notices for selected departments, with audit history. Existing notices are retained.

## Escalation

An unacknowledged deadline creates one durable escalation per original notification, assigned to authorized GENERAL_MANAGER recipients. The original recipient's activity records ESCALATED; acknowledging later preserves that history. Escalation delivery uses the same outbox retry/deduplication path. Escalations do not escalate recursively. If a manager is unavailable, the escalation stays pending. Deadlines are operational pilot defaults below and require departmental review; they are not manufacturing or quality specifications.

## Alert detection

- Material demand/reservation/issue transactions evaluate the existing Decimal/QC-aware material overview. Shortages create alerts keyed by source line and shortage quantity.
- The API worker checks the latest persisted MRP snapshot for projected shortages and purchase recommendations due within seven days. Snapshot alerts retain their source identity and do not authorize procurement spending.
- Imported purchase requests with an authorized purchase reference, past-due material lines and outstanding received quantity generate import-delay alerts.
- Saved production-plan capacity exceptions generate capacity alerts. Open orders due within three days or overdue generate delivery-risk alerts.
- Repeated detection deduplicates by source event/type. The pilot scans at most 100 late purchases, 100 recent plans and 100 due orders per tick; larger installations need a paginated queue. Events remain as historical evidence after their condition changes; source links open the frozen planning snapshot or the current business record, as appropriate. Scans use saved snapshots, not a fresh MRP calculation.
- REPORT_READY is an internal, owner-addressed producer hook. Prompt 18 must call it after an authorized report run is persisted. No report scheduler, email, SMS or live transport is claimed here.

## API and UI

`GET /api/notifications` accepts search, status (ALL/UNREAD/UNACKNOWLEDGED/ESCALATED), priority, department and page. Server-side pages contain 20 records. `POST /api/notifications/:id/read` and `/acknowledge` require CSRF. `GET/POST /api/notifications/preferences` accesses only the signed-in user's preferences.

Planning links include the exact run or production-plan ID. Recipients without broad planning access get a private source link in the center instead. `GET /api/notifications/:id/source` rechecks recipient/role permissions and returns only the linked material, quantities, dates, safety requirement and snapshot ID; it excludes prices and budgets. Source filters cannot select another user's notifications.

The Notification center replaces the former example records with TanStack Query polling, filters, source links, deadline/history views, read/acknowledge controls, preferences, pagination and empty/error/loading states. The existing header bell uses the same persisted recipient-scoped data and links to the center.

## Event policy table

Every timed policy escalates to GENERAL_MANAGER. Untimed NORMAL events do not require acknowledgement. Any listed permission suffices in addition to the recipient role.

| Event | Department | Recipient roles | Priority | Acknowledge within | Read permission |
| --- | --- | --- | --- | --- | --- |
| ORDER_CONFIRMED | MARKETING | FINANCE, STORE, PRODUCTION | HIGH | 24 hours | orders.read |
| ORDER_ACCEPTED | PRODUCTION | MARKETING, FINANCE, STORE | NORMAL | None | orders.read |
| ORDER_CLARIFICATION_REQUESTED | MARKETING | MARKETING | HIGH | 24 hours | orders.read |
| ORDER_CLARIFICATION_RESPONDED | MARKETING | PRODUCTION, FINANCE, STORE | HIGH | 24 hours | orders.read |
| MATERIAL_DEMAND | STORE | STORE, PROCUREMENT | HIGH | 24 hours | materials.read |
| MATERIAL_ALLOCATION | STORE | STORE, PRODUCTION | NORMAL | None | materials.read |
| MATERIAL_RESERVED | STORE | STORE, PRODUCTION | NORMAL | None | materials.read |
| MATERIAL_ISSUED | STORE | STORE, PRODUCTION | NORMAL | None | materials.read |
| MATERIAL_SHORTAGE | STORE | STORE, PROCUREMENT, PRODUCTION | HIGH | 8 hours | materials.read |
| PURCHASE_REQUESTED | FINANCE | FINANCE | HIGH | 24 hours | finance.read |
| BUDGET_APPROVED | FINANCE | PROCUREMENT | HIGH | 24 hours | procurement.read |
| BUDGET_REJECTED | FINANCE | PROCUREMENT | HIGH | 24 hours | procurement.read |
| PURCHASE_AUTHORIZED | PROCUREMENT | STORE | HIGH | 24 hours | procurement.read |
| GOODS_RECEIVED | PROCUREMENT | QC_TECHNICIAN, PROCUREMENT | HIGH | 24 hours | incoming.read |
| INCOMING_QC_RECORDED | QC | QC_TECHNICIAN | HIGH | 8 hours | incoming.read |
| INCOMING_QC_PASSED | QC | STORE, PRODUCTION | NORMAL | None | incoming.read |
| INCOMING_QC_FAILED | QC | QA_MANAGER, PROCUREMENT | CRITICAL | 4 hours | incoming.read |
| INCOMING_SPEC_CHANGED | QC | PRODUCTION, QA_MANAGER | NORMAL | None | incoming.read |
| BATCH_INITIALIZED | PRODUCTION | PRODUCTION, QC_TECHNICIAN | NORMAL | None | manufacturing.read |
| STAGE_STARTED | PRODUCTION | PRODUCTION, QC_TECHNICIAN | NORMAL | None | manufacturing.read |
| STAGE_SUBMITTED | QC | QC_TECHNICIAN, QA_MANAGER | HIGH | 8 hours | qc.read |
| QC_RECORDED | QC | QC_TECHNICIAN, QA_MANAGER | HIGH | 8 hours | qc.read |
| REWORK_SUBMITTED | QC | QC_TECHNICIAN, QA_MANAGER | HIGH | 8 hours | qc.read |
| QC_PASSED | QC | PRODUCTION | NORMAL | None | qc.read |
| QC_FAILED | QC | PRODUCTION, QA_MANAGER, QC_TECHNICIAN | CRITICAL | 4 hours | qc.read |
| QC_DISPOSITION | QC | PRODUCTION, QA_MANAGER, QC_TECHNICIAN | CRITICAL | 4 hours | qc.read |
| FINAL_PRODUCTION_RECORDED | QC | QC_TECHNICIAN, QA_MANAGER | HIGH | 8 hours | qc.read |
| FINAL_QC_RECORDED | QC | QC_TECHNICIAN, QA_MANAGER | HIGH | 8 hours | qc.read |
| FINAL_QC_PASSED | QA | QA_MANAGER | HIGH | 8 hours | qa.read |
| FINAL_QC_FAILED | QA | PRODUCTION, QA_MANAGER, QC_TECHNICIAN | CRITICAL | 4 hours | qc.read |
| FINAL_QC_DISPOSITION | QA | PRODUCTION, QA_MANAGER, QC_TECHNICIAN | CRITICAL | 4 hours | qc.read |
| QA_APPROVED | QA | PRODUCTION, STORE | NORMAL | None | qa.read |
| QA_REJECTED | QA | PRODUCTION, QA_MANAGER | CRITICAL | 4 hours | qa.read |
| QA_CORRECTION_REQUESTED | QA | PRODUCTION, QA_MANAGER | CRITICAL | 4 hours | qa.read |
| FINISHED_TRANSFER_REQUESTED | STORE | STORE | HIGH | 24 hours | pre-delivery.read |
| FINISHED_STORE_RECEIVED | STORE | DISPATCH, MARKETING, STORE | NORMAL | None | pre-delivery.read |
| SHIPMENT_CONFIRMED | DISPATCH | MARKETING, FINANCE | NORMAL | None | shipping.read |
| SHIPMENT_RETURN_REQUESTED | DISPATCH | STORE | HIGH | 24 hours | shipping.read |
| SHIPMENT_REVERSED | DISPATCH | MARKETING, FINANCE, DISPATCH | NORMAL | None | shipping.read |
| FORECAST_CHANGED | MARKETING | MARKETING, PRODUCTION | NORMAL | None | forecasting.read |
| FORECAST_REVIEWED | MARKETING | MARKETING, PRODUCTION | NORMAL | None | forecasting.read |
| DEMAND_PLAN_CREATED | MARKETING | MARKETING, PRODUCTION | NORMAL | None | forecasting.read |
| MRP_RUN_CREATED | PLANNING | PRODUCTION, GENERAL_MANAGER | NORMAL | None | planning.read |
| PRODUCTION_PLAN_CREATED | PLANNING | PRODUCTION, GENERAL_MANAGER | NORMAL | None | planning.read |
| PRODUCTION_PLAN_APPROVED | PLANNING | PRODUCTION, GENERAL_MANAGER | NORMAL | None | planning.read |
| PURCHASE_DEADLINE | PROCUREMENT | PROCUREMENT, FINANCE, PRODUCTION | HIGH | 8 hours | procurement.read, planning.read |
| IMPORT_DELAY | PROCUREMENT | PROCUREMENT, FINANCE, PRODUCTION | HIGH | 8 hours | procurement.read, planning.read |
| PROJECTED_SHORTAGE | PLANNING | STORE, PROCUREMENT, PRODUCTION | HIGH | 8 hours | materials.read |
| CAPACITY_CONFLICT | PLANNING | PRODUCTION, GENERAL_MANAGER | HIGH | 8 hours | planning.read |
| DELIVERY_RISK | PLANNING | PRODUCTION, GENERAL_MANAGER | HIGH | 8 hours | planning.read |
| REPORT_READY | REPORTING | Authorized report owner | NORMAL | None | reports.read |

## Running and verifying

After PostgreSQL is available, apply the additive migration with `npm run db:migrate`. The migration enriches existing notification metadata without changing recipients or acknowledgement state and creates preferences and immutable activity history. Historical notices receive department/priority metadata but no retroactive acknowledgement deadline. Run `npm run test:db` to apply every migration to a new random local test database and execute the HTTP, concurrency, retry and integrity suites. No company database is contacted.

See `prompt-17-verification.md` for actual verification results and outstanding checks. Prompt 18 remains a separate request.
