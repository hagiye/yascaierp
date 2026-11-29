# Released output into pre-delivery Store

Production opens **Pre-Delivery**, selects a traceable QA-released batch and requests an exact transfer quantity. The system creates/reuses the finished-goods lot from its approved final product-lot identity and release quantity. Requested transfers cannot exceed released output. A request creates no on-hand inventory.

Store opens the transfer and records actual quantity, location, receipt time and discrepancies. Partial receipts require a documented reason. Repeated submissions replay their result without creating stock twice; competing receipts cannot exceed the transfer's remaining quantity. Receipt, stock movement, balance, transfer status, audit and notifications commit together.

The lot page distinguishes released quantity, cumulative Store receipts, actual on-hand, reserved and available stock, and lists immutable receipts/movements with actor/time/reason. Warehouse receipt is mandatory for later shipment eligibility. Admin, Marketing and Dispatch can inspect authorized stock information but cannot receive; Production cannot receive its own transfer through Production authority. Marketing receives explicit read access to stock readiness, without write authority.

Successful receipt persists notifications to Dispatch, Marketing and Store linked to the transfer. Events retry/deduplicate using the existing outbox. No independent fake inventory counters are used.

| API under `/api/pre-delivery` | Permission |
| --- | --- |
| GET `/options`, `/transfers`, `/transfers/:id`, `/lots/:id` | `pre-delivery.read` |
| POST `/transfers` | `pre-delivery.request` (Production) |
| POST `/transfers/:id/receipts` | `pre-delivery.receive` (Store) |

New transfers carry a managed-workflow marker; legacy records are preserved and cannot be promoted through these APIs. Database guards require released traceable stock and receiving authority, and cap transfer/receipt quantities. Receipt and stock history remain append-only. No cancellation, over-receipt exception or stock adjustment endpoint is provided here. A discrepancy exceeding the request is rejected and needs a correctly authorized transfer; it does not create excess inventory.

All test values are isolated DEMO/UNAPPROVED fixtures. Actual QA/Production specifications and business-owner approvals remain separate. No company deployment or existing ERP migration.
