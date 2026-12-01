# Phase 0 — Risk, staging and rollback plan
Status: design only; backup/restore and deployment not executed.

| Risk | Impact / control | Decision owner |
| --- | --- | --- |
| Wrong target or parallel ledger | Critical: no implementation before target and authoritative ownership confirmed | Company IT + Finance (D01) |
| Unverified modules/permissions | Critical: restored staging, installed inventory, direct negative tests | IT + vendor (D02/D06) |
| QA criteria or expiry guessed | Critical: approved versioned SOPs; block unapproved live templates | QA + Production (D04/D05) |
| Duplicate movements/postings or lost events | Critical: transactional changes, constraints, idempotency, durable delivery, concurrent tests | Engineering + Finance |
| Data/filestore loss or irreversible migration | Critical: encrypted backups, verified isolated restore and rehearsed rollback | IT owner (D08) |
| Company/payroll/attachment leakage | Critical: backend scope across APIs, exports and workers | IT + HR (D06) |
| Machine interference | Critical: supported read-only interface, network separation; remote control excluded | Plant Engineer (D07) |
| Vendor support/privileged access unknown | High: contract and company-owned restore/admin evidence | Management (D09) |
| Unsupported benefit estimates | Medium: measured baselines and non-overlapping financial attribution | Department owners (D10) |

Before changes, capture database and filestore together, add-on/source revision, dependency/version inventory, configuration and secure recovery secrets; record checksum, capture time, responsible custodian, retention and access. Restore into an isolated environment and prove login, attachments, representative transactions, trial balance, stock/WIP balances and cross-company restrictions. RPO/RTO and restore duration remain unapproved under D08.

Migration rehearsal must preserve IDs/history, validate quantity and journal totals before/after, time locks, record backfill counts and test idempotent retries. Approve rollback checkpoints and reversible scripts. If posting or external effects make reversal impossible, use approved compensating business transactions rather than deleting evidence.

Pilot requires separate business approval, named operator and maintenance window. Pause writes/workers during coordinated rollback; restore matched code/database/filestore, reconcile events and any external effects, run smoke and accounting checks, retain incident evidence. No production deployment is authorized by this plan.

No credentials were requested or read for this phase. Provision QA-only secrets securely; rotate any previously exposed credentials through the accountable owner. Live automation control requires independent safety review and a separate explicit decision.

