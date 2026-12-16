# ERP Master Prompt Gap Matrix

Date: 8 December 2026

This matrix separates source-backed implementation evidence from policy decisions and unverified infrastructure. It is a repository assessment, not evidence of production readiness.

| Area | Evidence in this repository | Classification | Gap / decision required |
|---|---|---|---|
| React/NestJS/PostgreSQL foundation | npm workspaces, NestJS API, React/Vite, Prisma, migrations | Implemented and reusable | Keep the modular monolith; remove placeholder data claims |
| Authentication/RBAC | [auth.ts](../packages/shared/src/auth.ts), [access.guard.ts](../apps/api/src/auth/access.guard.ts), session models | Implemented for the current role set | Add named company/branch scope, MFA-sensitive policy and password recovery if required |
| Audit and idempotency | `AuditEntry`, quality/stock commands, idempotency keys in services | Partially implemented | Standardize stable error/request IDs and audit actor/tenant coverage |
| Outbox/notifications | notification migrations, [notifications.ts](../apps/api/src/orders/notifications.ts), notification worker/policy | Implemented in-process/partially external | Add dead-letter monitoring and verify crash/retry in PostgreSQL |
| CRM/quotation/contract/SO | orders, forecasting, [sales-hr.ts](../apps/api/src/sales-hr/sales-hr.service.ts), `ContractReference`, quotation models | Partially implemented | Add a complete quotation revision negotiation and signed-contract lifecycle where absent |
| RMP and material plans | material calculation and sales-order-linked material requests | Implemented for core demand | Add dedicated approved RMP version, process-loss approval and costed RMP review |
| Store inventory | stock lots, reservations, movements, FEFO and warehouse module | Implemented for core stock | Verify physical/lot/location rules against warehouse operations; add StockLocation UI completeness |
| Procurement/import | purchase requests, receipts, budget approvals, landed-cost fields | Implemented with pilot limitations | Add RFQ/supplier workflow, PO/import milestones and durable commitment lifecycle if business requires |
| Adhesive manufacturing | manufacturing stages, batch/QC gates, rework and release | Implemented and demo-gated | Approve real formulations, stage limits and routing; complete rework genealogy quantity reconciliation |
| Incoming QC | physical/lab review and lot release | Partially implemented | Preserve separate physical and laboratory form evidence; complete partial disposition UI/API |
| Final QA/CoA | release and CoA paths | Implemented for current schema | Verify real CoA template and authorized signatures |
| Shelf-life/pre-delivery | shelf-life helpers, shipping eligibility and pre-delivery receipts | Partially implemented | Complete approved per-product five-check schedule and overdue dispatch policy |
| Complaints/returns/recalls | customer-care module, models, service and tests | Implemented for pilot | Verify complete investigation closure, recall notice/recovery reconciliation and authorized RMA/recall UI |
| CAPA/QMS | QMS service/models and CustomerCare CAPA model | Partially implemented | Add complete CAPA effectiveness and document/audit/calibration workflows |
| Accounting | standalone accounting, AR/AP, ledger, bank, periods | Partially implemented | Verify posting design, approved tax rates, payroll integration and complaint financial postings |
| Maintenance | equipment, plans, work orders and spare issue | Implemented for pilot | Add full PM labor/spare/cost/downtime and approved read-only asset integration |
| HR/payroll | attendance and payroll-preview models | Partially implemented | Complete CSV commit, approved payroll calculation/journal and external HR/payroll decision |
| Reporting | server datasets, PDF/XLSX and schedules | Implemented for pilot | Complete production data reconciliation, durable scheduler and secure artifact retention |
| Machine automation | no gateway implementation | Not implemented | Requires machine safety design and a tested read-only Windows gateway |
| OpenAPI | NestJS routes exist but no Swagger document evidence | Not verified | Generate OpenAPI with stable error schemas and route docs |
| Multi-company isolation | no tenant/company model-wide enforcement found | Not implemented | Requires company/branch architecture decision and migration |
| Attachment storage | shared attachment concepts not fully available | Partially implemented | Add validated controlled object storage and authorized download URLs |

## Required labels

- `Reuse`: extend an existing working implementation.
- `Repair`: preserve behavior while correcting a verified defect.
- `Implement`: add an absent bounded workflow.
- `Configuration`: implement configurable policy approved by the business.
- `Decision`: requires YASCAI owner approval; code must not invent it.
