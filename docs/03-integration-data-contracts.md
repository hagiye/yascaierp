# Phase 0 — Integration data contracts
Status: proposed logical contracts. Accounting scope changed on 2026-12-01: Odoo is a benchmark only; standalone accounting uses local records and does not implement these external contracts.

Odoo ORM within approved add-ons and documented supported APIs remain the intended boundary. Model impact mapping must identify actual installed model, module/version/license, inherited fields/methods, ACLs, company rules, transaction hooks, migration and regression impacts. D02 blocks that mapping.

| Logical event | Required source links / payload | Consumer and control |
| --- | --- | --- |
| Receipt recorded | company, PO/receipt/line, supplier, lot, quantity/UoM, location, spec version | Atomically create physical and lab obligations; quarantine availability |
| Inspection reviewed | inspection/sample/check IDs, frozen criteria, results/units, evidence, actor/reviewer, outcome, quantity disposition | Authorized stock release only for conserved accepted quantity; failures retained |
| Stage submitted/reviewed | work order/batch/stage, predecessor, criteria, operator/reviewer, measurements and origin | Backend gate checks; no client-supplied PASS authority |
| Batch released | batch/lot, final inspection, genealogy, release signer, quantity and policy version | CoA and five uniquely numbered tasks; retry-safe creation |
| Dispatch confirmed | customer/order/delivery/lot allocations, dispatch time, QA clearance, CoA revision | Revalidate expiry, due checks, stock and customer constraints within transaction |
| Rework consumed/produced | NCR/order, all source lots and decimal quantities/UoMs, new output lots/yield | No duplicate consumption, negative stock or genealogy cycle |
| Commercial obligation changed | company, stable obligation ID, plan/PO/bill/payment allocation, currency/amount, expected cash date | One remaining cash commitment; preserve revisions and reconcile native ledger |
| Machine measurement | source system/event ID/sequence, device, batch mapping, source+received UTC timestamps, unit/value, quality/provenance | Read-only buffer; dedupe, validate, quarantine unmapped/bad events; no automatic QA approval |

Common envelope: schema version, company, immutable event ID, entity reference, occurred/received timestamps, correlation ID, actor/source and revision. Decimal values travel as strings with explicit currency/UoM. Server validates company access and identifier links. Same idempotency key plus different content is rejected; equivalent retries have one business effect. Persist outbox with the business transaction, deliver at least once, dedupe per authorized recipient, track attempts/retry/acknowledgement/escalation. Audit old/new sensitive values and reasons without secrets.

Machine transport, clock skew tolerance, queue capacity/retention, replay window, network topology, vendor protocol and error budgets are undecided (D07). Unsupported direct machine DB edits and remote control remain out of scope. Use approved encrypted channels and least-privileged credentials when the interface is verified.

