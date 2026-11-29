# YASCAI SmartERP — Codex Implementation Playbook

**Version:** 1.0  
**Prepared:** 26 November 2026  
**Stack:** React + TypeScript + Vite · NestJS + TypeScript · TanStack Query · Zod · PostgreSQL · Prisma  
**Reference UI:** `YASCAI_Integrated_ERP_Notifications_Reports_PDF_Excel.html` (design/reference only)  
**Scope:** An integrated, demonstrable ERP, starting with **confirmed sales order → raw materials → procurement/finance → production → stage QC → final QA → pre-delivery → shipment**, then extending to forecasting, planning, executive charts, end-to-end workflow visualization, reporting, in-app notifications and attendance.

> **How to use:** Open your repository in Codex. Copy **one prompt at a time**, starting at Prompt 00. Let Codex implement it, run tests and report results before continuing. Keep this file and `AGENTS.md` in the repository. Never ask Codex to generate fake production data or treat sample quality tolerances as validated product specifications.

## Milestone map

| Phase | Prompts | Result |
|---|---|---|
| Foundation | 00–04 | Project, database, authentication, master data |
| Core order-to-shipment | 05–12 | Working transactional business flow |
| Decision support | 13–16 | Forecasting, MRP, planning, charts, workflow visualizations |
| Enterprise UX | 17–19 | Notifications, reports, attendance integration |
| Assurance / deployment | 20–22 | Tests, pilot hardening, final implementation review |

### Required architecture

```text
yascai-erp/
├── AGENTS.md
├── implementation.md
├── docker-compose.yml
├── apps/
│   ├── web/                 # React, TanStack Query, Zod, responsive UI
│   └── api/                 # NestJS REST API, RBAC, domain services
├── packages/
│   └── shared/              # Shared Zod schemas and public DTO types
├── docs/
└── tests/                   # E2E test suites / fixtures
```

### Core nonnegotiable rules

1. The server determines valid state transitions, approval authority, QC pass/fail and shipment eligibility. Never trust client-supplied statuses.
2. An **incomplete, pending or failed mandatory QC check blocks** the next controlled stage and final release. No generic admin override.
3. Only approved production/BOM/QC plans may be used for live batches; **DEMO/UNAPPROVED** templates cannot authorize real production.
4. Capture who, what, when, prior/current state, reason, and linked record for important transitions in append-only audit logs.
5. Preserve rejected/reworked inspection history and the exact specifications used for each batch.
6. Use `Decimal`/PostgreSQL `numeric` for material quantities, money and unit conversion. Protect concurrent stock reservation, receipts and shipments.
7. A forecast is **not** a confirmed order or an authorization to purchase. Link forecast consumption to sales orders to avoid counting demand twice.
8. In-app notifications are generated reliably for all business milestones; do not silently drop notification events. Consider a transactional outbox for downstream distribution.
9. Maintain and link order, contract reference, purchase requests, stock lots, manufacturing batches, QC results, QA release, pre-delivery receipts and shipments.
10. Implement role-scoped reports, exports and dashboards using real database queries, never independent fake KPI figures.
11. Production-specific acceptable QC limits, recipes, processing parameters and methods require sign-off by YASCAI's QA and Production teams.
12. The **remaining Ashwa Technologies vendor support period is three months**, not six, for remediation context; UAT was already signed off and the previous implementation fully paid. This new-stack project is a proposed MVP, not a claim that YASCAI has authorized a replacement or migration.

---

# Copy-ready Codex prompts

## Prompt 00 — Codex project rules and repository inspection

```text
You are implementing YASCAI SmartERP for YASCAI & Family PLC, which manufactures labeling/casein adhesive, corrugation and pasting starch, sizing starch, lamination adhesive, wood adhesive, and PET adhesive.

Read implementation.md and inspect all repository files before making changes. If a YASCAI HTML prototype is present, analyze its navigation, branding, dashboards, notifications and reporting as visual references only. Do not treat its demonstration values as business truth.

Create/update AGENTS.md with permanent engineering rules:
- Monorepo: apps/web (React/Vite/TypeScript), apps/api (NestJS/TypeScript), packages/shared (Zod schemas).
- TanStack Query for server data; PostgreSQL + Prisma for persistence.
- Domain/business rules and RBAC enforced in NestJS.
- Approved versioned BOM and QC specifications; stage QC always gates progression.
- Decimal quantity/cost, transactions/concurrency control, audit logs, reliable notifications, idempotent critical requests.
- Minimal accessible responsive YASCAI blue/green/orange design.
- Clearly mark DEMO/UNAPPROVED sample data.
- For each requested milestone: inspect, plan briefly, implement code, add tests, execute relevant checks, fix introduced errors, summarize changed files and blockers, then STOP.
- Never fabricate test pass results or deploy to production without authorization.

Create/update README.md describing the plan and local commands as they become available. Do not scaffold apps in this step. Report inspection findings and stop.
```

**Acceptance:** `AGENTS.md` exists, repository reviewed, no unrelated changes.

## Prompt 01 — Monorepo, frontend, backend and local PostgreSQL

```text
Read AGENTS.md and implementation.md. Set up npm workspaces:
- apps/web: Vite React TypeScript, React Router, TanStack Query and Zod.
- apps/api: NestJS, configuration, strict validation, /api/health endpoint.
- packages/shared: shared exported Zod schemas/types.
- PostgreSQL service in docker-compose.yml with persistent named volume and localhost-only port exposure.
- Prisma current stable compatible version and correct PostgreSQL adapter/configuration for that version.
- Root dev, lint, typecheck, test and build scripts; .env.example for each app.

React app shell: YASCAI navy/blue/green/orange, responsive sidebar, user menu, notification bell, breadcrumbs, navigation to Dashboard, Orders, Forecasting, Planning, Materials, Procurement, Finance Approvals, Manufacturing, QC, QA Release, Pre-Delivery, Shipping, Reports and Attendance (later module). Keep initial pages as explicitly labeled placeholders.

Use version-compatible official configuration, avoid deprecated APIs. Add a frontend API health query and backend database readiness check.

Run Docker, migrations if needed, dev startup, typecheck and build. Fix issues, report commands/results, STOP.
```

**Acceptance:** Both apps start, frontend calls health endpoint, PostgreSQL reachable.

## Prompt 02 — PostgreSQL/Prisma business schema and migrations

```text
Read AGENTS.md. Design an evolvable Prisma/PostgreSQL schema and apply versioned migrations for:
- Users, role assignments, customers, products, raw materials, units/conversions.
- Sales orders, order items and customer contract references.
- BOM revisions, BOM lines, production template versions, stage definitions, QC check definitions.
- Raw material stock lots, stock movements, reservations, material requests, goods receipts, purchase requests/lines and budget approvals.
- Production batches, frozen batch stages/checklists, QC attempts/results, nonconformities, authorized rework and final QA releases.
- Finished-goods lots/movements, pre-delivery transfers/receipts, shipments/shipment items.
- Notifications, transactional event outbox if needed, audit entries.

Use UUID primary keys, appropriate foreign keys and indexes, numeric quantity/money, unique references, enums for states, UTC timestamps, immutable history for QC and stock. Support multiple order items, multiple batches per item, partial shipments. Link each finished-goods lot to its batch and release; link every stage to the exact frozen QC criteria.

Do not duplicate core records. Document the entity model and workflow invariants in docs/data-model.md. Add migration and relational-integrity tests. Run migration/generation/typecheck. STOP.
```

**Acceptance:** Schema migrates from empty database; relations support traceable partial shipping.

## Prompt 03 — Authentication, RBAC and user workspaces

```text
Implement secure authentication with login/logout/me endpoints and server-side permission guards.
Roles: MARKETING, PRODUCTION, STORE, PROCUREMENT, FINANCE, QC_TECHNICIAN, QA_MANAGER, DISPATCH, GENERAL_MANAGER, ADMIN.
Use safe password hashing; secure session or robust token implementation. Validate inputs with shared Zod. Apply server-side authorization on all write actions. Admin is NOT automatically a QA approver.

React: login form, protected routes, permission-based menus and a 'My Work' page. Development seed accounts only, with credentials explicitly marked development-only. Do not expose production secrets.

Test unauthorized access, role restriction, expired sessions, logout and login failures. Run all checks and STOP.
```

**Acceptance:** Staff can sign in; unauthorized approvals are blocked by backend.

## Prompt 04 — Six products, approved BOMs and quality templates

```text
Create product master API and UI with six product categories:
1. Labeling Adhesive (Casein-based)
2. Corrugation and Pasting Starch
3. Sizing Starch
4. Lamination Adhesive
5. Wood Adhesive
6. PET Adhesive

Seed separate configurable stage templates (examples, NOT validated SOPs):
Casein: material QC → weighing → hydration → mixing → conditioning → screening → final application test → packaging.
Corrugation/Pasting: material QC → weighing → carrier phase (if applicable) → secondary starch → blend → condition → bond/application test → packaging.
Sizing: material QC → recipe selection → dispersion → cooking/treatment if applicable → adjustment → stabilization → sizing test → packaging.
Lamination: incoming QC → formulation → mixing → dispersion → conditioning → filtration → laminate bond test → packaging.
Wood: incoming QC → grade selection → charging → blending → conditioning → screening → wood bond test → packaging.
PET: incoming QC → application selection → mixing → conditioning → property adjustment → screening → PET adhesion/compatibility test → packaging.

Each stage supports instructions, mandatory QC flag, test method/reference, qualitative or quantitative values, upper/lower specification bounds, sample rules, role requirements and version.

All demo BOM ratios and QC limits must be clearly DEMO/UNAPPROVED. Unapproved definitions cannot be used for real production. Add draft/review/approve lifecycle and authorized QA/Production approval for active production use. No made-up thresholds presented as ISO-approved.

Implement catalog, product detail, BOM version and QC template viewers; tests for versioning and approval boundaries. STOP.
```

**Acceptance:** Six product configurations can be inspected and versioned independently.

## Prompt 05 — Marketing confirmed orders and production acceptance

```text
Build confirmed order workflow (quotation negotiations and contract signing are out-of-scope, but record their approved references).
Marketing enters customer, approved contract/purchase-order reference, product lines, quantities, delivery date and customer requirements. Confirmed order creates notifications to Finance, Store, Production.
Production accepts order or requests clarification; invalid state transitions rejected.

API: POST/GET /api/orders; GET /api/orders/:id; POST /api/orders/:id/accept; POST /api/orders/:id/request-clarification.
React: order list with filters, new order Zod form, order detail/progress timeline, Production acceptance inbox.
Use transaction for order+audit+notification events; idempotency for duplicate submissions. Ensure order references are unique.

Tests: roles, validation, notifications, order status transitions, duplicate requests. STOP.
```

**Acceptance:** Marketing creates order; Production accepts; linked notifications appear.

## Prompt 06 — Store availability, BOM explosion and stock reservation

```text
On accepted orders, calculate raw material demand using approved BOM revisions, yield factors and unit conversions. Create linked material request; Store sees required/on-hand/QC-released/reserved/projected shortages.
Store can reserve and issue raw material lots to a batch. Only incoming-QC-passed lots usable. Use row locks or safe atomic conditional updates to prevent oversubscription under simultaneous requests. Maintain append-only stock movements and source reference.
Shortage creates procurement need, without automatically purchasing. No negative released available stock or duplicate issue. Freeze the BOM revision used.

React: material requirement detail, warehouse availability, reservations, issues, shortage queues. API and tests for sufficient/insufficient stock, QC quarantine and concurrent reservation. STOP.
```

**Acceptance:** Batch material demand traces back to order and approved BOM; stock cannot double-reserve.

## Prompt 07 — Procurement, import lead times and Finance budget approval

```text
Implement shortage → Procurement purchase request → Finance approval → purchase reference → goods receipt → incoming QC → usable stock.
Purchase request contains material, quantity, intended need date, supplier, currency, estimated price, landed cost estimate and import lead-time assumptions. Finance separately approves/rejects budget; no purchase authorization when rejected/pending. Store receives actual quantity; QC passes or quarantines each lot.

React: Procurement queue, purchase request form, Finance approval inbox, goods receipt and incoming QC screens.
Use role guards, audit, notifications, transactional changes. Track supplier manufacturing, shipping, customs and inspection time as configurable planning fields.
Tests: rejected purchase, partial receipt, quarantined material, approval authority, no hidden budget bypass. STOP.
```

**Acceptance:** Shortage resolved only by received and QC-approved material; Finance approves budget.

## Prompt 08 — Manufacturing batches and ordered execution stages

```text
Implement ProductionBatch creation from accepted order items. Verify materials issued and selected approved BOM/QC template. Freeze template/version/checklist on batch.
Create ordered production stages: WAITING → IN_PROGRESS → AWAITING_QC → PASSED, with QC_FAILED/ON_HOLD/REWORK/AWAITING_RETEST exception states.
Production can record operator, process measurements, dates, quantities, deviations and submit finished stage for QC; Production cannot mark its own mandatory QC PASS. Stage N+1 start must be rejected unless prior required stage has authorized PASS. Handle concurrent actions transactionally.

React: manufacturing queue, batch detail, step-by-step timeline and lock explanations. Tests: skipping stages, material shortages, unauthorized transitions and concurrency. STOP.
```

**Acceptance:** Production can perform stage 1, submit for QC, but cannot skip inspection.

## Prompt 09 — Mandatory per-stage QC and documented failure handling

```text
Implement real server-side mandatory QC enforcement using frozen stage checklists.
A QC Technician enters sample identity, method, instrument/reference, measured values, qualitative observations, attachments/links, timestamp. Compare numeric measurements to approved limits. A stage can PASS only if all required applicable checks exist and pass and authorized QC reviewer confirms. If required definition is missing/unapproved, BLOCK PASS.
FAIL sets batch ON_HOLD, creates nonconformity, notifies QA Manager and Production. QA Manager chooses documented disposition: HOLD, REJECT or AUTHORIZE_REWORK with retest instructions. A retest creates a new immutable attempt; previous failed evidence remains. No generic 'force pass' or admin override.

React: QC queue, stage checklist, pass/fail records, nonconformities, rework decisions, retest history. Use transactions and backend authorization.
Tests MUST prove pending/failed/missing/out-of-limits QC prevents next stage and successful authorized retest permits continuation. Run tests; STOP if any gate test fails.
```

**Acceptance:** Critical QC gates tested against direct API requests, not merely disabled buttons.

## Prompt 10 — Final laboratory inspection and QA Manager batch release

```text
After all required production stages PASSED, execute product-specific final laboratory and application checks and packaging/identity inspections. QA Manager release screen shows full batch record, QC attempts, deviations, material lots and actual quantities.
Only QA_MANAGER can approve a release; reject/request-correction decisions create records and notifications. Backend must verify all mandatory results PASSED, every blocking nonconformity resolved, correct specification versions, positive finished quantity, packaging checks, and complete traceability.
Record approver ID, timestamp, decision, specification version and review notes. Prevent silent edits to released records. Rejection holds batch.

Build API, release inbox/detail, tests for missing checks and unauthorized release. STOP.
```

**Acceptance:** Only verified batches receive an authorized QA release.

## Prompt 11 — Finished goods into pre-delivery store

```text
Implement QA-released finished-goods transfer from Production to pre-delivery warehouse. Production requests transfer; Store records actual received quantity, discrepancies, product lot/batch, location and time. Only accepted, released inventory is eligible for Dispatch.
Prevent duplicate receipt, receipt of unreleased batch and negative stock. Maintain immutable movement history and visibility into reserved vs available finished goods. Notify Dispatch, Marketing and Store on receipt.

Build transfer queue, receipt screen, pre-delivery lot view; test release dependency and receiving concurrency. STOP.
```

**Acceptance:** Released stock becomes available for shipment only after Store receipt.

## Prompt 12 — Shipment, partial fulfillment and traceable delivery notes

```text
Implement Dispatch workflow: select customer sales order, eligible released pre-delivery lots, quantities, destination, transporter/vehicle, planned and actual shipment dates. Generate printable delivery note; record confirmed shipment and notify Marketing/Finance.
Use transaction and concurrency protection for lot deduction and fulfillment updates. Never ship unapproved/unreceived stock, exceed available inventory or overship remaining ordered quantities without an authorized exception. Support partial shipments with PARTIALLY_SHIPPED and SHIPPED states.
Delivery note contains customer, order, product, batch/lot, quantities, transport ref and dispatch date. Preserve shipment history and support controlled reversal/adjustment instead of editing confirmed records.

Build Dispatch screens and automated tests for partial shipment, double-submit and simultaneous allocation. STOP.
```

**Acceptance:** End-to-end confirmed order can be shipped; every shipped kg links to a released production batch.

## Prompt 13 — Recurring customer forecasts and contracts/demand history

```text
Add customer forecasting to the existing ERP. Marketing records time-phased product demand by customer, contract/ref, date/period, quantity, source (contract schedule, customer early forecast, historical trend), confidence, status and revision. Preserve actual confirmed orders separately.
Link sales orders to forecast lines and implement forecast consumption/offset so confirmed quantities are not double-counted. Track forecast revisions and changes to expected delivery dates. Include contract delivery schedules where available; do not mistake customer estimates for legal purchase commitments.

Create CustomerForecast, ForecastLine/Revision, ForecastConsumption and a versioned DemandPlan using existing Customer/Product/Order records.
Implement an explainable moving-average or seasonal baseline only when enough historical orders exist, with confidence/insufficient-history indicator and manual Marketing review.

React: customer forecasts grid with month/week selection, edit/revise views, confirmed vs forecast demand chart, revision history. Tests for linked-order consumption, duplicate prevention, time-bucket alignment. STOP.
```

**Acceptance:** Confirming an order consumes its matching forecast quantity rather than doubling demand.

## Prompt 14 — Time-phased MRP, import purchase dates and Finance cash forecast

```text
Build deterministic time-phased Material Requirements Planning using approved BOMs and the consolidated demand plan.
For each material and week/month: calculate gross requirement, QC-released on-hand, existing reservations, scheduled receipts by expected availability date, required safety/minimum stock, projected ending inventory, shortage, planned purchase quantity and latest purchase order date.
Include yield factors, unit conversions, supplier MOQ/order multiples, supplier lead times, production-to-port shipping, customs, receiving, incoming QC and safety buffer; back-schedule order dates from when Production requires material. Flag infeasible past-due dates.
Finance sees estimated purchase budget by period, multi-currency unit prices and exchange-rate assumptions, freight/duty landed cost, and actual projected supplier payment milestones. Distinguish forecast cash need from approved spending and purchase commitments.

Create versioned PlanningRun with snapshot/cutoff, material projections, purchase recommendations and cost assumptions; allow recompute and show differences. Procurement converts authorized recommendations into purchase requests through existing Finance approval, NEVER directly into committed purchase orders.

React: material projected balances chart, material shortage list, import/order timeline, Finance funding chart, clickable trace to demand line and BOM. Tests for time-phased inventory, late receipts, safety stock, import lead times, financing periods, Decimal arithmetic. STOP.
```

**Acceptance:** System indicates what to buy, how much, by when and estimated cost/funding month.

## Prompt 15 — Production planning, capacity and exception tracking

```text
Integrate accepted orders and forecast demand into a production planning module. Calculate proposed batch counts using approved batch sizes/yields and customer delivery dates. Check equipment, work center/team availability, planned maintenance, shift calendars, required QC windows and raw material availability. Prevent overlapping committed work-center assignments.
Create draft/approved ProductionPlans and PlannedBatches; tentative plans must not consume actual inventory unless the approved allocation action runs. Record plan revisions and named Production Manager approval. Do not treat unconfirmed forecasts as hard committed orders unless explicitly planned as make-to-stock.
Track planned vs actual production dates, quantities, delay reasons and responsibility. Notify management about over-capacity, overdue raw materials, impending missed delivery dates and QC holds.

React: planner calendar or Gantt-like schedule (accessible table fallback), capacity and delay alerts, weekly/monthly plan comparison. Add role/state tests. STOP.
```

**Acceptance:** Managers see feasible planned production dates and why any batch is delayed.

## Prompt 16 — Dashboard charts, clickable insights and integrated workflow diagram

```text
Implement a first-class, interactive Executive Dashboard AND an Order-to-Shipment Workflow visualization in the existing React application (not as static screenshots).

Dashboard requirements:
- Query all KPIs from NestJS/PostgreSQL with role-aware APIs and accurate date-range filters.
- KPI cards: open customer orders; upcoming forecast demand; raw material shortages; import orders requiring early placement; Finance approvals; planned vs actual production; QC pending/failed; QA release queue; pre-delivery ready stock; partially shipped/delivered orders.
- Charts: weekly/monthly/yearly order demand; confirmed vs forecast demand; product-wise production plan vs actual; QC stage pass/fail and hold trends; material projected stock vs safety threshold; procurement lead-time risk; budget forecast vs approved spend; shipment progress.
- All cards and chart segments are CLICKABLE: navigate with query-string filters to real underlying lists, then to source records; no dead-end charts.
- Include time period, department, product, customer and status filters. Respect role permissions for financial/HR data.
- Use a compatible charting library (e.g. Recharts) with keyboard access, labels, accessible data-table fallback, empty/loading/error states and responsive layout.

Workflow visualization:
- Create an interactive, data-driven per-order workflow graph that displays:
  Marketing confirmed order → Production acceptance → BOM/material check → Store reserve/issue; shortage branch → Procurement request → Finance budget approval → order/import → receipt → incoming QC → stock release; Production batch → every product-specific stage + QC gate → failed QC hold/rework/retest branch → final QC → QA Manager sign-off → pre-delivery Store receipt → Dispatch/shipping.
- Do not use a decorative static Mermaid diagram as the only implementation. Build reusable nodes/edges or a stepper/graph component driven by persisted order/batch statuses; each node clickable to underlying detail.
- Show responsible department, state (pending/blocked/action required/passed/failed), who last acted, timestamp, due date and notifications on hover/click or a details panel.
- Highlight the current blocking gate and the next permitted action. For failed QC, visually show hold and allowed disposition path.
- If one order has multiple items or batches, show parent order and selectable subflows per batch; do not pretend one workflow state applies to all batches.
- Provide an accessible list/stepper fallback on small screens and for screen readers.
- Add 'Open Workflow' on order detail, batch detail, dashboard and relevant notifications.

Backend:
- GET /api/dashboard/summary, /api/dashboard/trends, /api/orders/:id/workflow (or equivalent)
- Reuse existing domain data; no invented counts/status.
- Optimize aggregated queries and expose stable DTOs validated by Zod.

Add tests verifying KPI arithmetic/filtering, chart navigation, correct branch/status mapping, QC holds, multi-batch orders and no data leakage across unauthorized roles. Run lint, types, tests and build. STOP.
```

**Acceptance:** Charts display real aggregates, each chart opens records, workflow diagram shows actual gates and exception branches.

## Prompt 17 — Enterprise-wide in-app notifications and escalation

```text
Build reliable in-app notification coverage for EVERY consequential ERP workflow event: orders, changes, Production acceptance, materials/reservations/shortages, procurement, Finance approvals, import delays, incoming QC, production stage start/completion, QC pass/fail/hold/retest, QA release, pre-delivery receipts, dispatch, forecast changes, impending purchase order deadlines, projected stock below safety level, capacity conflicts and periodic-report readiness.

Implement a central typed domain event catalog and notification policy table mapping event → recipients/roles → priority → linked entity → expected acknowledgement time → escalation. Persist notifications transactionally or use a transactional outbox. Dedupe repeat events appropriately. Support unread/read, acknowledge, filters, search, priority, department, source links, user preferences and escalation activity. Ensure users cannot read notifications intended for other roles or users.

React: header bell/unread counter, dedicated Notification Center, priority chips, actionable deep links and acknowledgement; TanStack Query periodic refresh. Optional live transport later; do not pretend to send actual SMS/email.

Tests for all critical event types, read permissions, failed delivery/retry/outbox reliability, acknowledgement, deduplication and escalation behavior. STOP.
```

**Acceptance:** Important transitions create persistent, correct recipient notifications with direct record links.

## Prompt 18 — Periodic reports, advanced filters, PDF and Excel exports

```text
Build Reporting & Intelligence module using actual PostgreSQL data and server-side role-filtered reporting APIs.
Departments: Marketing, Production, Store/Inventory, Procurement, Finance, QC/QA, Dispatch, Planning, HR/Attendance (when present), Management, Audit.

Reports: customer orders and fulfillment, demand forecast accuracy, material requirements and projected shortages, imports and procurement commitments, finance budget/cash projections, production plan vs actual, batch stage durations, QC pass/fail/holds/rework, final QA release, pre-delivery stock, shipment timeliness, notification/escalation performance and audit activity. Include attendance only once its module exists.

Filters: date start/end, department, product, product category, customer, raw material, supplier, batch, status, assignee, time grouping (daily/weekly/monthly/quarterly/yearly) and searchable text where relevant. Validate filters in Zod; permissions and filter enforcement on the backend.

Create PDF and XLSX exports from SAME filtered server-side dataset and totals as on-screen results. Exports must contain title, filter context, generated timestamp/timezone, column headers, consistent numeric precision, and optional summary charts when appropriate. Stream/report size limits and protect formula injection in spreadsheet cells. Do not expose sensitive unauthorized data through export URLs.

Periodic schedules: per-authorized-user saved report definitions, frequency (daily/weekly/monthly/quarterly), recipients/permission scope, execution time/timezone and persisted run history. Use a backend scheduler/queue and store generated artifacts securely; do not rely on the browser remaining open. Provide preview, manual run, historical runs, download, and scheduling success/failure notifications. Prefer simple local scheduler for pilot, explain production requirements.

React: report catalog, filter panel, preview table/charts, save schedule, past runs, export PDF/XLSX buttons. Add tests for filters, totals, RBAC, scheduling logic, export correctness and Excel formula sanitation. STOP.
```

**Acceptance:** Same filters yield consistent screen/PDF/XLSX totals; schedules run server-side.

## Prompt 19 — Attendance and payroll-ready HR extension (separate phase)

```text
Implement minimal Attendance module separately from core order-to-shipment, without compromising existing modules. Employee registry references Users where applicable. Build work shifts, check-in/out, attendance records, leave, overtime approvals, supervisor correction requests, immutable change history and monthly attendance summary suitable for later payroll integration.

Support two future data sources: fingerprint/biometric-device adapter interface (do not claim a device is connected without a tested integration) and standardized CSV/XLSX attendance import with preview, mapping, deduplication, validation and import audit. Never store raw biometric fingerprint templates unless explicitly required and approved; prefer event records from device integration.

Roles: HR, supervisors, employees, payroll reviewers. Add appropriate permission model rather than reusing unrelated Production roles. Track timezone, shifts across midnight, public holidays, leave, approved overtime, missing punches, lateness and corrections.

React: Daily Attendance, Employees, Shifts, Exceptions, Leave, Overtime, Imports, Monthly Summary. Add department/date filters, chart and PDF/XLSX-ready exports through Reporting. Backend tests for reconciliation and approval rules. STOP.
```

**Acceptance:** Monthly attendance summary derives from reviewed records; no fake payroll integration claim.

## Prompt 20 — Automated integration, quality and concurrency tests

```text
Create deterministic end-to-end test fixtures and execute a complete business transaction:
Confirmed Labeling Adhesive order → production acceptance → approved BOM → available stock reservation/issue → batch → all product-stage QC passes → final QA release → pre-delivery receipt → full shipment.

Also test:
- Shortage → procurement → Finance approved → purchase → receipt → incoming QC → issue.
- QC failure → stage/batch hold → QA disposition → rework/retest → resume.
- Pending QC cannot advance; missing approved checks cannot pass; Production/Admin cannot self-approve QA release.
- Insufficient lot quantity, double reservation, concurrent requests, duplicate approvals/shipping, partial shipments and over-ship attempts.
- Forecast consumed by linked confirmed order, projected inventory by date, import late-order calculation, Finance budget calendar and capacity conflicts.
- Notification recipient correctness, report role filters, PDF/XLSX values, workflow node mapping, chart drilldowns.
- Attendance tests only if attendance has been implemented.

Use Jest/Supertest or compatible Nest test tooling for API; Vitest/Testing Library for React; Playwright for browser E2E when feasible. Execute tests against isolated PostgreSQL test database and seed clearly labeled fixtures.

Run typecheck, lint, tests, builds and E2E. Fix defects introduced. Record actually executed commands and pass/fail/skip with reasons in docs/qa-results.md. Never report unrun tests as passed. STOP.
```

**Acceptance:** Fully traceable happy path and blocked failure paths are proven by tests.

## Prompt 21 — Deployment-ready pilot and system handover

```text
Prepare a secure pilot package, NOT a production deployment. Document Node/package versions, installation steps, environment variables, secrets management, roles, schema migrations, backups and tested restore, TLS/HTTPS, hosting, monitoring, CORS and secure session settings, structured error logs/correlation IDs, health/readiness checks, rollback, retention, attachment storage, report schedules, and least-privilege database users.

Provide Docker production-style examples for NestJS and React, environment-specific deployment files, backup/restore scripts and a clean migration procedure. Disable demo credentials/seeds in production. Document upgrade and data ownership/migration considerations, including what must be coordinated with Ashwa Technologies if the actual YASCAI Odoo environment will be integrated or replaced.

Create docs/deployment.md, docs/user-guide.md, docs/admin-guide.md, docs/known-limitations.md and docs/qa-approvals-required.md. Clearly mark required YASCAI approvals for real BOMs, QC test ranges, manufacturing SOPs, supplier lead times, tax/accounting rules and hosting/control arrangements.

Run a clean setup and backup/restore exercise in an isolated environment. Report evidence and remaining blockers. Do not deploy to company systems. STOP.
```

**Acceptance:** A reviewer can run the pilot from documented instructions and distinguish validated features from demonstrations.

## Prompt 22 — Final feature audit against supplied HTML prototype

```text
Inspect the React/NestJS application alongside the provided YASCAI HTML prototype (if available), implementation.md, and AGENTS.md. Create a feature-to-implementation matrix for:
- Executive and department dashboards, interactive charts, record drilldowns.
- Complete order-to-shipping workflow and clickable, live workflow diagram.
- Six product-specific production routes and QC gates.
- Forecasting, imports, inventory safety stock, procurement and Finance planning.
- Planning calendar and plan-vs-actual tracking.
- In-app notifications and escalations.
- Periodic reports, department/date filters and PDF/XLSX exports.
- Attendance and payroll-ready summaries (if included).
- Audit/security and role-based menus.

For each item, label IMPLEMENTED + TESTED, IMPLEMENTED BUT NOT VERIFIED, PARTIAL or NOT IMPLEMENTED, with relevant source files and test evidence. Identify gaps and propose the smallest prioritized follow-up prompts; do not claim parity where it does not exist.

Run final lint/typecheck/tests/build, summarize actual results, and STOP.
```

**Acceptance:** Honest implementation coverage and prioritized backlog, no misleading completion statements.

---

## Emergency fix prompt (use whenever Codex breaks a previous milestone)

```text
STOP adding features. Read AGENTS.md and inspect the failing module. Reproduce the current failure, isolate the root cause, apply the smallest safe change, and preserve existing migrations and completed workflows. Add a regression test, run relevant lint/typecheck/tests/build, and report exact commands/results. Do not implement the next milestone, rewrite unrelated modules, or claim tests passed if they were not run.
```

## Mandatory review checkpoints

| After prompt | Demonstrate to business owner | Required decision |
|---|---|---|
| 04 | Six product templates, proposed QC stages | QA/Production confirm actual approved SOPs and methods |
| 07 | An order with material shortage and Finance approval | Store/Procurement/Finance validate responsibilities |
| 09 | Failed QC blocks next stage | QA Manager signs off on gate behavior |
| 12 | Completed order through shipment | Marketing/Production/Store/Dispatch validate full process |
| 14 | Forecast → raw material import and cash need | Marketing/Procurement/Finance validate assumptions |
| 16 | Charts and interactive per-order workflow | GM validates KPIs and decision drilldowns |
| 18 | Role-filtered periodic PDF/XLSX reports | Department heads verify calculations and permissions |
| 21 | Pilot, backups, roles, security, traceability | Management approves any live pilot separately |

## Suggested scope boundary

**First working MVP:** Prompts **00–12 + 17 + 20**. These build a genuinely integrated order-to-shipment system with in-app notifications and tests.  
**Forecasting/planning intelligence:** Prompts **13–16**.  
**Management reporting:** Prompt **18**.  
**Attendance:** Prompt **19**, independently prioritized (not needed to ship adhesives).  
**Pilot/security handover:** Prompts **21–22**.

Use one complete casein labeling adhesive transaction to prove the vertical slice early, but ensure all six products run through the same configurable engine. Begin broader deployment only after validated production specifications, quality release rules and business-owner acceptance.
