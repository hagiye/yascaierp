# Phase 0 — Role and access matrix
Status: proposed target responsibilities; actual Odoo groups/record rules and named assignments unknown (D06).

| Target role | Create/write | Approve/release/post | Read/export scope | Forbidden |
| --- | --- | --- | --- | --- |
| Sales/Marketing | contracts/orders/complaints within authority | Confirm orders per policy | Authorized customers/company | QC release, journal posting |
| Warehouse | receipts, physical findings, movements | Physical Store receipt | Assigned warehouse/company | Unilateral rejected-stock release |
| Procurement | requests/PO proposals/import milestones | Approved purchasing authority only | Company supplier records | Self-authorizing budget bypass |
| Production operator/supervisor/manager | Work logs, batch execution, plan/BOM proposals | Production definition approval per policy | Assigned work/company | Own mandatory QC approval, stage bypass |
| Lab analyst / QA supervisor | samples/results/evidence | Independent test review as authorized | Assigned quality/company | Rewrite failed evidence |
| QA Manager | specifications, disposition proposals | Final release; approved QA policy and CoA authority | Authorized quality/company | Generic force-pass, automatic rework expiry reset |
| Finance Manager/accountant/treasurer | Bills/invoices/bank/forecast per assigned duties | Separate budget, posting, payment approvals and thresholds | Authorized finance/company | Silent posted-entry rewrite |
| Maintenance | equipment/work/service records | Assigned technical sign-off | Assigned assets/company | Machine control via ERP without separate approval |
| HR/payroll | employment and approved attendance inputs | Separate payroll review and disbursement authority | Restricted employee/company | Broad public payroll export |
| CEO/executive | approved management planning | Delegated business authority only | Source-linked authorized summaries | Implicit QA authority |
| System/company privileged admin | User/role configuration with approval | Security administration | Audited least-privilege scope | Automatic business release/posting authority |
| Auditor | None | None | Authorized read/export with sensitive fields restricted | Business mutation |

Current local roles are MARKETING, PRODUCTION, STORE, PROCUREMENT, FINANCE, QC_TECHNICIAN, QA_MANAGER, DISPATCH, GENERAL_MANAGER and ADMIN in packages/shared/src/auth.ts. They do not distinguish every target supervisor/operator/Finance duty. AccessGuard requires explicit policies; release service requires QA_MANAGER and excludes Production. Current local QC entry/review permissions require detailed segregation review; no live company isolation is proven.

Every target model/API/export/attachment/background job needs allowed-company enforcement; default company must belong to allowed companies. Value thresholds, delegation, dual-role conflicts, export rights and named assignments await owner approval. Test direct API/import/cron bypass, role revocation, attachment URLs, cross-company identifiers and privileged-user business actions. Hiding menus is insufficient.

