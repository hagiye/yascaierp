# Integrated QMS discovery and gap analysis

## Implementation update — 7 December 2026

The current Quality Management request authorizes this extension of the repository's NestJS/Prisma application. It does not authorize Odoo replacement, production deployment or ISO certification. The older discovery below remains a historical assessment.

The `/quality-management` workspace and `/api/quality-management` API now provide:

| Area | Implemented behavior |
| --- | --- |
| Certificates of Analysis | QA-only issuance from an unexpired approved release and its actual reviewed final results. Freeze product/customer/order/lot, quantity/unit, specification revision, measured values, methods, limits, sampling, SOP and calibration references. One immutable certificate per release; withdrawal preserves evidence. View/print the certificate with its current approval/withdrawal/expiry status. |
| Complaints | Reuse Customer Care intake and Marketing triage. Assigned active QA/Production owners complete their separate investigations; completed findings are immutable. QA records disposition and evidenced customer response/closure. Open CAPAs, recalls, returns and incomplete investigations block closure; a recall/return disposition needs its corresponding resolution record. |
| CAPA | QA creates a complete root-cause/corrective/preventive plan with owner/deadline. Owner records implementation evidence; an independent QA reviewer verifies effectiveness. Effective actions close; ineffective actions return to OPEN. Implementation and verification evidence is retained in append-only audit and command history. |
| SOP control | Immutable numbered revisions, draft/demo distinction, separate QA and Production approval, and withdrawal decisions. Demo procedures cannot be approved. New approved revisions supersede older ones; drafts do not silently deactivate the current procedure. An SOP document alone does not authorize live production or replace frozen BOM/QC/template approvals. |
| Calibration | Immutable instrument-reference/certificate/date/outcome/evidence records with independent QA review. CoA issuance requires approved PASS evidence covering the final measurement's Nairobi calendar date; due day, failure, withdrawal and pending approval block it. Historical calibration and failed evidence remain. |
| Recall tracing | Trace raw lots forward to batches/finished lots/customer shipments, or batches back to actual issued lots. Initiation freezes a batch trace and affected delivered quantities using Decimal arithmetic, immediately contains unshipped stock, and supports approval, recovery, discrepancies and closure. Optional complaint linkage is checked against the affected customer/batch. Pending/approved/active recall containment blocks backend shipment eligibility, including the existing manual recall path. |

QMS commands validate shared Zod contracts, check server permissions and role/owner authority, serialize changes, bind idempotency keys to actor/content, and commit audit/outbox evidence atomically. ADMIN has read access and no implicit approval authority. Recall initiation locks finished lots in the same order as dispatch before taking its shipment snapshot. Recall and failed-calibration notifications are critical and use the existing durable notification delivery/retry mechanism. No external customer messages are sent.

Migration `202612070001_quality_management` adds `QualityDocument`, `QualityDecision`, `QualityCommand` and `RecallBatch`, with foreign keys, uniqueness and immutable evidence triggers. It replaces the old blanket investigation/recall-scope update triggers with controls that preserve assignments and scope while permitting one-way evidenced investigation completion and bounded cumulative recovery. Existing QC/release history and gates remain intact. Complaint responses now read through the active transaction rather than a separate connection before commit.

Current limits: this is a single-entity pilot. Calibration validity is enforced for final measurements at CoA issuance; it is not a new universal instrument gate on every existing incoming/stage QC entry. CoA issuance is an explicit QA action and is not automatically required for every shipment. External laboratory/device connectivity, controlled binary attachment storage, customer/regulatory communications, automatic calibration/CAPA scheduling, training and audit certification are not implemented. Existing return disposition/financial remedy and broader reprocessing genealogy are separate workflows. Actual SOPs, methods, calibration intervals and quality policies require YASCAI QA/Production review.

Verification actually executed on 7 December 2026:

| Command / scope | Actual result |
| --- | --- |
| `npm test` | Passed: 68 API tests, 81 web tests and 32 shared tests at that run. |
| `npm run test -w @yascai/api` after recall regressions were added | Passed: 71 API tests. |
| Final `tsx --tsconfig tsconfig.test.json --test test/qms.test.ts` | Passed: 14 QMS tests, including duplicate recovery lines, safe replay, actor conflicts, CoA snapshot values, CAPA segregation and recall reconciliation. |
| Final `npm run test -w @yascai/web -- src/QualityManagement.test.tsx --maxWorkers=1` | Passed: 3 QMS page tests after final UI changes. Earlier focused purchasing/shipping/QMS run passed 20 tests. |
| Final `npm run typecheck`, `npm run build`, `npm run lint` | Passed. Web build emitted dependency annotation and bundle-size warnings. |
| `npm run db:validate` and `git diff --check` | Passed. |
| `npm run test:db` | Failed before migrations or HTTP fixtures: `ECONNREFUSED 127.0.0.1:55432`. New migration application, SQL trigger execution, database-backed HTTP and concurrency behavior remain unverified. |

The original recovery endpoint now shares quality-command idempotency, rejects duplicate shipment lines, records prior/current recovery quantities and emits durable recall notifications. Its repeated-request regression passed. No migration was applied, production deployment performed, or commit created by this QMS task. QA/Production business review and a successful isolated PostgreSQL integration run remain required before accepting the pilot for live use.

## Historical discovery — 30 November 2026

Inspection date: 30 November 2026. Scope: the attached COMPLETE INTEGRATED QMS request, repository discovery only. No application changes, migrations, installation or deployment were performed for this assessment.

## Repository and architecture finding

This checkout is an npm-workspace ERP with React/Vite in `apps/web`, NestJS in `apps/api`, shared Zod contracts in `packages/shared`, and PostgreSQL/Prisma persistence. `implementation.md` was read in full. Its sequential milestone rules and `AGENTS.md` remain applicable; this discovery does not start another implementation milestone.

No Odoo add-on manifests, Odoo configuration or Odoo module source were found in the application file inventory. The only application HTML found was the Vite entry point. The requested actual Odoo installation, installed-module registry, edition/version, company configuration and production permission assignments were not available for inspection. Consequently, this report cannot establish which supported Odoo features are installed or recommend specific Odoo add-ons as compatible. Repository source is not evidence of the live company's installed modules.

There is a material architecture mismatch: the attached request calls for native Odoo extensions, while the supplied engineering rules and implementation playbook prescribe NestJS/Prisma. Do not introduce an Odoo scaffold, duplicate quality subsystem or migration into this checkout on that basis. Identify the intended deployment repository and integration boundary before implementation. Nothing here authorizes replacement of the existing ERP.

## Existing integration surfaces

`apps/api/src/app.module.ts` registers authentication, catalog, orders, materials, procurement, manufacturing, quality, release, warehouse, shipping, forecasting, dashboard and reporting modules. Reporting source and its migration are untracked work in progress; notification files and other files also have pre-existing modifications. Their presence does not establish completion or deployed schema state. These changes were preserved.

| Requested area | Source evidence and current scope | QMS gap |
| --- | --- | --- |
| Purchase and incoming QC | `procurement/procurement.service.ts`, `procurement/incoming.service.ts`, `materials/incoming.ts`: purchase/receipt links, quarantined lots, frozen approved criteria, measured results, explicit review and failed evidence | No distinct automatically opened physical and laboratory inspection pair established. Current review releases the whole lot on PASS; partial purchase receipts are not partial QC acceptance. Incoming failed attempts cannot currently be replaced/retested through this service. Restricted physical inspection-location workflow needs definition. |
| Configurable inspection forms | Prisma QC specifications, frozen checks, attempts/results/reviews; `InspectionPanel.tsx`, `IncomingQC.tsx`, `Quality.tsx` | Existing checklists are reusable, but all ten requested form families, conditional questions, controlled attachment storage and printable inspection reports are not established. No company-scoped inspection model found. |
| Production gates | `manufacturing/gates.ts`, `manufacturing/manufacturing.service.ts`, `quality/quality.service.ts`: frozen stages, backend transition checks, review and documented disposition | Confirm factory's three checks, order, methods and QA-approved limits. Existing configurable stages do not validate the reported temperature/pH sequence as an approved SOP. |
| Final laboratory and QA release | `release/release.service.ts`: exact approved frozen specification, mandatory results, material readiness, unresolved-NCR checks, independent QA authority, immutable decisions | No controlled CoA generation/approval/validity model found. Separate released/held/rejected quantity disposition requires design; existing release quantity is tied to the submitted output record. |
| Shelf life | No product/batch shelf-life policy or expiry model found in Prisma; the `expiresAt` match belongs to authentication sessions | Add approved versioned rules, storage requirements, expiry calculation, customer minimum remaining life and documented rework expiry policy. Nine months is reported context, not an approved universal calculation. |
| Five later inspections | No scheduled shelf-life inspection entity or quality schedule worker found | Missing five policy-derived events, sampling/results, calendar, trends, due/overdue escalation and due-date-dependent stock blocking. Do not invent intervals. |
| Pre-delivery QA | `warehouse/warehouse.service.ts` provides Production transfer and actual Store receipt; `shipping/eligibility.ts` checks released batch, receipt identity and available quantity | Store receipt is not QA clearance. Missing dedicated request/review, customer specification, CoA, expiry and due-inspection checks. These must be rechecked transactionally at dispatch confirmation. |
| Rework genealogy | QC NCR/disposition/rework authorization and immutable retest attempts exist; raw-lot issues and batch/order links supply initial traceability | Same-batch retest authorization does not establish a multi-input reprocessing order with quantities, additional raw lots, new output batch, yield, costing and forward/backward genealogy. |
| Complaints and CAPA | Production/final nonconformity and disposition records exist | No complete customer complaint/CAPA case model, delivery linkage, owner/deadline/follow-up or evidenced closure workflow found. |
| Controlled documents and readiness | Versioned BOM/QC/template approvals and evidence references exist | No complete SOP document control, internal audits, training, management reviews, calibration or supplier-quality lifecycle found. No ISO certification claim is supported. |
| Dashboards and notifications | `dashboard/dashboard.module.ts`, `EnterpriseUI.tsx`, notification policy/service, persisted ERP links | Existing ERP summaries are partial coverage. Shelf-life, CAPA, complaints, CoA, rework cost and cost-of-poor-quality indicators need source records first. Notification policies lack these future event families. |
| Finance and maintenance | Procurement budget approval exists; planning includes maintenance-related capacity inputs | This is not evidence of installed Odoo Accounting or Maintenance. Comprehensive accounting/cost integration and equipment calibration linkage are not established. |
| Security and audit | `auth/access.guard.ts` requires explicit route policies; `release/release.service.ts` rejects Production and requires QA_MANAGER. Prisma audit/movement/review records and integrity migrations exist | Separate permissions for new CoA, expiry, deviation and CAPA actions remain necessary. No Company/companyId model found: multi-company isolation is a design and acceptance gap, not proven by role checks. |

Paths in the table are relative to `apps/api/src` unless a different location is specified. Prisma evidence is in `apps/api/prisma/schema.prisma`; web components are in `apps/web/src`.

## Acceptance evidence and limits

Existing database HTTP suites include `apps/api/test/database/procurement-http.ts`, `materials-http.ts`, `manufacturing-http.ts`, `quality-http.ts`, `release-http.ts` and `shipping-http.ts`. Source assertions cover quarantine, blocked unauthorized review/release, mandatory results, stage gates, failed evidence/retest, receipt dependencies, duplicate requests and concurrency scenarios. These are reusable regression candidates, not a claim that the attached QMS requirements pass.

Missing acceptance scenarios follow the gaps above: independent physical/lab inspection creation, quantity-level partial incoming acceptance, CoA validity, five approved schedule events, expiry and overdue-check dispatch blocking, permitted dispatch before future checks, dedicated pre-delivery clearance, multi-input rework genealogy, complaint traceability and company isolation.

Actual checks in this discovery: read the attachment and complete playbook; inventoried source, migrations, documentation and tests; inspected module registration, incoming review/release logic, QA release gates, shipment eligibility, route authorization, notification policies and existing verification reports; checked Git status and searched for Odoo manifests and QMS model fields. These are static inspection results only.

Lint, typecheck, automated tests, build, database migration validation and live ERP regression tests were not run: this change adds documentation only and does not verify or modify application behavior. Previous verification files retain their original scope. In particular, `docs/prompt-17-verification.md` reports PostgreSQL integration checks blocked by a refused local database connection; no current successful database execution is inferred from that report. Live Odoo installed-module inspection was not possible without the actual environment.

## Proposed implementation order and prerequisites

First resolve the Odoo-versus-current-stack target using the actual ERP repository or an installed-module export with Odoo edition/version, module states and custom add-on inventory. Inspect role groups, record rules, companies, warehouses/locations, lot tracking, current transactions and upgrade constraints there. Obtain QA/Production-approved inspection methods and specifications, partial acceptance rules, CoA authority, shelf-life/rework policy, five check scheduling rules and dispatch requirements. No production access or deployment is needed for this documentation step.

Then map the agreed work into explicitly requested milestones while preserving existing playbook sequence and review checkpoints. Proposed dependency order follows the attachment: incoming physical/lab QC and quantity disposition; production gates; final QA and controlled CoA; NCR-linked rework genealogy; shelf-life and five inspections; pre-delivery QA with dispatch revalidation; complaints/CAPA; controlled documents/calibration/training; real-record dashboards/escalation; full integration/regression tests. Company isolation must be designed before adding company-owned business records and exercised across every affected API and export.

For each authorized implementation milestone, preserve existing records and immutable evidence, use approved versioned criteria, enforce independent backend authority, keep quantity arithmetic decimal, protect stock changes transactionally and retain idempotent audit/notification behavior. Require positive and direct-bypass tests against isolated persisted data. Do not activate demonstration specifications or assume software installation confers certification.

Business-owner checkpoints after prompts 04, 07, 09, 12, 14, 16, 18 and 21 remain required; their approval is not established by repository files. Ashwa Technologies has three months of remaining support; previous UAT was signed off and the prior implementation fully paid. No replacement, migration or company-system deployment has been performed. Discovery ends here.
