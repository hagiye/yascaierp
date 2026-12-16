# Master Prompt Test Plan

## Test levels

### Unit and shared contract tests

- Zod boundary validation
- Permission policy separation
- Decimal arithmetic and date/period calculations
- State and eligibility helpers
- Formula injection/report filter sanitization

### API integration tests

- Direct unauthorized endpoint attempts
- Idempotency and duplicate retry behavior
- Transaction state transitions
- Row-lock/concurrency paths
- Outbox and notification recipient correctness
- Cross-record mismatch rejection

### Database reconciliation tests

- Migration drift and constraints
- No negative released stock
- No oversubscription or overreceipt
- QC gate dependencies
- Shipment fulfillment/traceability
- Recall/RMA quantity reconciliation
- Ledger balance and duplicate posting prevention

### React tests

- Role-aware navigation
- Loading/error/empty states
- Form validation
- Complaint joint-assignment UX
- Drill-down and accessible chart/list alternatives

### Browser E2E

- Login and role workspaces
- Confirmed order to shipment journey
- Complaint to joint investigation to RMA/recall remedy
- PDF/XLSX export
- Notification acknowledgement

## Priority acceptance evidence

1. Missing/failed/pending mandatory QC rejects stage advancement and final release.
2. Only QA_MANAGER can release; Production/Admin cannot self-approve.
3. Store cannot issue unreleased/quarantined lots.
4. Concurrent reservations and shipments cannot oversubscribe stock.
5. Complaints create durable QA and Production assignments.
6. RMA/recall quantities cannot exceed delivered eligibility.
7. Recall scope snapshot is immutable and widening/narrowing is audited.
8. Returned stock remains quarantined until an authorized QA disposition.
9. Credit/refund/replacement cannot duplicate financial or stock actions.
10. Dashboard/report values use real filtered database aggregates.
11. Company/role boundaries reject cross-scope reads and mutations.
12. Outbox retries do not duplicate business actions.

## Existing evidence

The repository already contains per-milestone verification files under [docs](.). Run them with the root scripts, but only claim database or browser behavior as passed when those environments are actually available.
