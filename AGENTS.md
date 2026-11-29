# YASCAI SmartERP engineering rules

## Scope and milestone discipline

- Read `implementation.md` completely and inspect repository files before making changes. It is the implementation source of truth.
- Implement only the requested prompt, sequentially from 00 through 22. Do not skip milestones or start the next milestone without a request.
- For each milestone: inspect existing code, explain a brief plan, implement the required code and migrations, add meaningful automated tests, run relevant lint/typecheck/tests/build and migration checks, fix introduced errors, summarize changed files, actual verification results and blockers, then STOP.
- Preserve existing working functionality. Keep changes focused, reusable and maintainable.
- Prompt 00 is documentation and inspection only: do not scaffold applications, dependencies or database infrastructure.
- Never fabricate test results. Report unrun checks as not run, with reasons. Never deploy to production without authorization.

## Architecture

- Use an npm-workspace monorepo: `apps/web` for React + Vite + TypeScript, `apps/api` for NestJS + TypeScript, and `packages/shared` for shared Zod schemas and public DTO types.
- Use TanStack Query for frontend server data, Zod for boundary validation, and PostgreSQL + Prisma for persistence.
- Enforce domain rules, RBAC, valid state transitions, approval authority and shipment eligibility in NestJS. Client menus and disabled controls are not authorization.
- Connect modules through shared business records. Preserve traceability across orders, contracts, procurement, stock lots, manufacturing batches, inspections, release, warehouse receipts and shipments.
- Query real persisted data for dashboards, workflow status, reports and exports. Enforce role permissions and filters on the backend, including exports.
- Build minimal, accessible, responsive interfaces using YASCAI navy/blue, green and orange. Interactive charts need record drilldowns and accessible table alternatives.

## Manufacturing and quality invariants

- Support six independent product configurations: labeling/casein adhesive, corrugation and pasting starch, sizing starch, lamination adhesive, wood adhesive and PET adhesive.
- Only approved, versioned BOMs, production plans/templates and QC specifications may authorize live production. Freeze the exact specifications and checklist used by each batch.
- Missing, incomplete, pending or failed mandatory QC always blocks the next controlled stage and final release. Enforce this in backend transactions and test direct API attempts to bypass gates.
- Production cannot approve its own mandatory QC. Only an authorized QC reviewer can confirm a pass; only QA_MANAGER can approve final release. ADMIN is not automatically a QA approver. No generic override or force-pass path.
- Retain immutable failed/rejected inspection evidence, nonconformities, disposition, authorized rework and subsequent retest attempts. Do not overwrite history.
- Require all mandatory checks to pass, blocking nonconformities to be resolved, and complete traceability before QA release. Shipment requires released stock actually received by Store.
- Label all sample recipes, ratios, tolerances, templates and fixtures `DEMO/UNAPPROVED`. They cannot authorize real production. Actual recipes, methods, processing parameters, SOPs and acceptable QC limits require YASCAI QA and Production sign-off.

## Data integrity and reliability

- Use Decimal/PostgreSQL numeric for quantities, money, costs and unit conversions; avoid floating-point business arithmetic.
- Use transactions and concurrency protection for reservations, issues, receipts, approvals and shipments. Prevent negative available stock, duplicate movements, double reservations and overshipping.
- Make critical requests idempotent, with unique references and server-side duplicate protection.
- Keep append-only audit logs recording actor, action, timestamp, prior/current state, reason and linked entity for important transitions. Preserve immutable stock and QC history.
- Persist business notifications reliably with the related transaction or a transactional outbox. Support deduplication, retry and authorized recipients; never silently drop consequential events.
- Forecasts are separate from confirmed orders and purchasing authority. Consume linked forecasts when orders are confirmed to avoid double-counting. Procurement spending requires Finance approval.
- Keep secrets out of source control. Development accounts and fixtures must be explicitly marked and disabled for production use.

## Business context and review

- Treat any supplied HTML prototype as a visual reference only; its example values are not business truth.
- Preserve the required business-owner review checkpoints in `implementation.md` after prompts 04, 07, 09, 12, 14, 16, 18 and 21.
- The remaining Ashwa Technologies support period is three months. UAT was already signed off and the previous implementation fully paid. This proposed MVP does not imply authorization to replace or migrate the existing system.
