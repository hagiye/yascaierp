# Assumptions and Open Decisions

## Approved assumptions used in the local MVP

- PostgreSQL and Prisma remain the authoritative persistence implementation.
- The application is a modular monolith, not a service-per-module rewrite.
- Existing stock, audit and quality ledgers are authoritative.
- All manufacturing recipes, QC limits and shelf-life values are demo unless YASCAI signs and approves them.
- ADMIN is not automatically QA or recall authority.
- Development seed accounts are disabled in production.
- Email/SMS delivery is not claimed without tested transport configuration.
- Live Odoo and Windows application integration require separate technical verification.

## Local MVP tenant and approval decisions

- D01 for this local MVP: company, branch and department scope is the selected isolation hierarchy.
- The tenant foundation includes persisted company/branch/department memberships and request-header scope selection.
- Domain record filtering and migration of all existing business rows to tenant ownership remain an implementation phase; the foundation must not be reported as complete company isolation.
- D02: existing independent approval boundaries remain mandatory, including separate QA/Finance/GM authorities and dual-role conflict prevention.

## Open decisions

| ID | Decision | Owner | Blocking scope |
|---|---|---|---|
| D01 | Company/branch/division boundaries and data isolation | YASCAI + IT | Identity, reports, stock and finance |
| D02 | Named approval policies and dual-role conflicts | GM/HR/Finance/QA | All release, posting and recall actions |
| D03 | Signed contract format and Sales confirmation policy | Marketing/Legal | Quotation/SO confirmation |
| D04 | Approved formulations, BOM revisions, batch sizes and process loss | Production + QA | Live manufacturing |
| D05 | Incoming and in-process physical/lab specifications | QA + Store | Lot release and manufacturing gates |
| D06 | Shelf-life and five-check product policies | QA | Expiry and pre-delivery clearance |
| D07 | Recall scope authority, external notice and closure rules | QA/GM/Legal | Recall state and closure |
| D08 | Ethiopia tax, invoice, credit, refund and accounting rules | Finance/Legal | Real ledger postings and statutory reports |
| D09 | Payroll, statutory deductions and overtime rules | HR/Finance/Legal | Payroll integration |
| D10 | Attachment storage, retention and URL policy | IT/Security | Contracts, evidence and complaints |
| D11 | Email/SMS/Push transport, sender and escalation policy | IT/Management | Notification delivery |
| D12 | Worker deployment and scheduler durability | IT | Notifications, reports and expiry escalation |
| D13 | Read-only machine gateway and supported data points | Plant Engineering/QA | Equipment and process logs |
| D14 | Backup, restore, retention and disaster recovery targets | YASCAI IT | Pilot/production operations |

## Risk register

- Database-backed workflows exist, but a live PostgreSQL end-to-end proof may be unavailable in the current environment.
- Current UI forms may expose IDs directly; production UX needs lookup/search and authorization-aware options.
- Full recall closure and recall-wide scope widening/narrowing require additional UI and reconciliation testing.
- The accounting module must not be treated as statutory or approved before Finance sign-off.
- No live machine data or regulatory decision claim is permitted.
