# Materials and Store workflow (Prompt 06)

Production opens **Materials**, selects an accepted order item and an approved, non-demo BOM revision, and records a reason. One material request covers the full item quantity. Duplicate requests for that item are rejected; retrying the same request key returns the original result.

Demand per BOM line is:

`ordered quantity × output-unit conversion ÷ BOM base quantity ÷ yield factor × BOM line quantity × material-unit conversion`.

Each source line rounds upward to six decimal places. Repeated material lines are combined in the material stock unit. Intermediate arithmetic uses Decimal with 60-digit precision. An explicit directed conversion between matching dimensions is required whenever units differ; there is no inferred conversion chain or density assumption. The BOM identity, revision, quantities, factors, conversion identities and rounding convention are frozen in the request. Later conversion changes cannot alter that demand.

Production prepares a **PLANNED allocation batch** by selecting an approved production template and final QC specification. Eligibility checks include approved mandatory stage specifications. The batch receives the request's frozen BOM and a snapshot of the selected template and specifications. This is a material allocation prerequisite: it creates no execution stages and exposes no production start or QC approval action. Prompt 08 must initialize execution from this existing allocation and frozen snapshot, rather than create a duplicate batch or silently select newer specifications.

Store reserves matching stock lots against demand lines. A `RELEASED` flag alone does not qualify a lot: its latest incoming inspection must have an independent QC Technician's pass review, complete mandatory frozen criteria, approved non-demo source specifications and passing measured values. Quarantine, missing checks/reviews, pending/failed results, out-of-limit measurements and blocking incoming nonconformities exclude stock. This milestone exposes no incoming QC authoring or release endpoint; those remain Prompt 07. Historical blocking incoming nonconformities conservatively hold the lot until a future disposition/retest workflow is implemented.

Reservation locks the request and lot, checks remaining demand and released available quantity, and updates the reserved balance atomically. Issue locks those records again, rechecks QC, consumes one entire active reservation, decreases on-hand/reserved balances together, and appends an immutable movement with lot, reservation, batch, actor, reason and timestamp. A partial issue is represented by reserving smaller quantities first. Stock receipt/release and later QC writers must acquire the same lot lock. Unique issue-per-reservation protection and request keys prevent double issue.

Warehouse totals use material stock units. Lots in other units are displayed by the API but excluded from usable balances; receipt normalization belongs to Prompt 07. Detail-page uncovered quantity compares one request with currently free stock. Reservations on subsequently QC-blocked lots are shown separately and cannot cover usable demand. The shared shortage queue consumes free stock once across requests, oldest first, so competing demands cannot each claim the same balance. It is an immediate stock projection; scheduled receipts and time-phased MRP belong to Prompt 14. Persisted demand plus the queue constitute procurement needs, with no purchase request or spending authorization created automatically.

All consequential actions append audit and transactional notification/outbox evidence. Demand notifies Store and Procurement; allocation/reservation/issue notify Store and Production. Missing recipients leave events pending, and the existing 30-second worker retries persisted events with deduplication. The bell shows authorized order and material events, with material links usable by Procurement.

## API and permissions

| Route | Permission |
| --- | --- |
| `GET /api/materials`, `/api/materials/options`, `/api/materials/requests/:id` | `materials.read` |
| `POST /api/materials/requests` | `materials.request` (Production) |
| `POST /api/materials/requests/:id/prepare-batch` | `materials.allocate` (Production) |
| `POST /api/materials/requests/:id/reservations` | `materials.reserve` (Store) |
| `POST /api/materials/reservations/:id/issue` | `materials.issue` (Store) |

Writes require a UUID request key, a reason, an authenticated session and CSRF protection. Admin alone has no stock write authority. General notification preferences/escalations remain Prompt 17.

## Scope limits

One full-order-item allocation batch is supported here. Batch splitting, execution stages and additional production allocations remain for Prompt 08. Reservation cancellation, stock adjustments/reversals and returns have no mutation endpoints in this milestone. Existing business approval checkpoints remain in force. No real recipe, incoming limit or manufacturing method has been approved by this implementation; DEMO/UNAPPROVED seed records remain ineligible.
