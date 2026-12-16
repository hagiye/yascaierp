# Ordered Execution Backlog

The following backlog is ordered by safety and cross-module dependency. Items marked policy may require YASCAI approval before implementation can claim operational validity.

## 1. Discovery and hardening

1. Add company/branch scope and least-privilege tenant filtering.
2. Standardize request IDs, stable API error codes and OpenAPI.
3. Reconcile outbox notifications with crash/retry/dead-letter tests.
4. Add controlled attachment storage and signed/authorized downloads.
5. Complete local migration and PostgreSQL reconciliation evidence.

## 2. Commercial foundation

1. Complete quotation revisions and signed contract state machine.
2. Add Sales/contract amendments and approval policy.
3. Add dedicated approved RMP versioning and production acceptance review.
4. Link RMP lines to precise batches, costs and shortage status.

## 3. Store/procurement

1. Complete StockLocation and FEFO UI.
2. Add supplier RFQ/PO/import milestones and landed-cost commitment.
3. Separate incoming physical and lab forms with partial approved quantities.
4. Verify quarantine, reserved and already-issued stock calculations.

## 4. Manufacturing and quality

1. Freeze real approved formulations and product routing.
2. Complete batch input/output quantity reconciliation and scrap.
3. Complete quantity-bearing rework genealogy for original and added lots.
4. Add five per-product shelf-life policies and pre-delivery enforcement.
5. Complete CoA template and independent authorized signatures.

## 5. Post-delivery customer action

1. Complete complaint investigation timeline and overdue escalation.
2. Complete RMA receive/inspect/QA disposition UI and ledger movements.
3. Complete recall notice/acknowledgment/recovery reconciliation.
4. Complete complaint/CAPA closure rules and reopen/management review.

## 6. Finance

1. Obtain approved chart-of-accounts, tax and posting policies.
2. Reconcile procurement, inventory, COGS and complaint costs to GL.
3. Complete AR/AP, credit/refund/replacement and cash posting controls.
4. Complete payroll journal integration only after HR/Finance rules are approved.

## 7. Maintenance/automation

1. Complete maintenance labor, budget, spare, downtime and cost transactions.
2. Add a tested read-only local process gateway.
3. Never expose direct machine start/stop or undocumented commands.

## 8. Intelligence and operations

1. Reconcile every KPI and report to source transactions.
2. Add durable worker deployment and report artifact retention.
3. Run load/concurrency and isolated PostgreSQL browser E2E suites.
4. Prepare backup/restore and disaster recovery evidence.

The company/branch/department membership and active-scope foundation now covers customers, contracts and the sales-order/stock/batch/shipment scope chain. Existing unrelated modules are not yet tenant-filtered. Next implementation work is tenant ownership/filtering across all remaining domain records, not a claim of complete isolation. Unapproved production and financial policies remain blocked.
