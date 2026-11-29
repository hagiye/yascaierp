# Dispatch, partial fulfillment and delivery notes

Dispatch selects an accepted customer order and actual Store receipts of its QA-released lots. The server derives product, order item, unit, lot, batch and QA release from the receipt; clients cannot provide shipment status or substitute batch eligibility. Receipt movement evidence, free on-hand, unconsumed receipt quantity and remaining ordered quantity are checked in locked transactions. Actual shipment time cannot precede the latest relevant Store receipt/return or be in the future.

Confirming a shipment creates immutable lines and stock movements, deducts stock once, updates fulfillment from persisted active shipments, and commits audit/outbox/Marketing/Finance notifications. Partial shipments set PARTIALLY_SHIPPED; all ordered lines must be fulfilled for SHIPPED. Other order items can still enter Materials and Procurement after a partial shipment. Confirmed commercial quantities, contract references and dates remain immutable.

The order timeline combines original commercial decisions with an append-only fulfillment journal. Every shipment line retains receipt, lot, batch, release and order-item links. The detail screen provides a real-data printable delivery note with customer/order, destination, quantities/units, product/lot/batch, transporter/driver, vehicle and planned/actual dates in Africa/Nairobi. Browser print/save is provided; this does not claim a separate PDF export engine or customer proof-of-delivery integration.

## Controlled return/reversal

Dispatch requests a return with reason. This does **not** change stock or fulfillment. Store must explicitly verify every shipment line physically returned in full, with its actual quantity, original recorded location and return time. Partial returns or relocation are rejected by this milestone's full-return workflow. They require a future controlled adjustment/relocation workflow; no generic override is provided.

Store confirmation appends return receipt/lines and exact reversal movements referencing the original shipment movements, restores stock once and marks the original shipment REVERSED. Fulfillment is recomputed. Original shipped quantities/transport details remain immutable and visible; a new shipment needs a new reference/key. Replaying the original confirmation cannot reship returned goods. A return request alone never creates available stock.

Marketing, Finance and Store have explicit read access to delivery/return records. Only Dispatch can confirm shipment/request return; only Store can receive the physical return. ADMIN has no automatic write authority.

| API under `/api/shipping` | Authority |
| --- | --- |
| GET `/options`, `/shipments?orderId=...`, `/shipments/:id` | `shipping.read` |
| POST `/shipments` | `shipping.confirm` (Dispatch) |
| POST `/shipments/:id/request-return` | `shipping.request-return` (Dispatch) |
| POST `/shipments/:id/receive-return` | `shipping.receive-return` (Store) |

Strict Zod schemas, authenticated role/origin/CSRF checks, idempotency, order/lot locks, atomic balance updates, append-only audit and persistent deduplicated notifications apply. Database guards require receipt/release/movement/quantity evidence and atomic fulfillment history. Legacy shipments are preserved and excluded from managed endpoints.

## Required business-owner checkpoint after Prompt 12

**Awaiting actual Marketing, Production, Store and Dispatch review/sign-off.** Demonstrate one complete transaction from confirmed order through material issue, approved frozen production stages, QC/QA, actual Store receipt, partial and full shipment and a retained delivery note. Demonstrate attempts to ship pending/failed/unreceived/excess stock being blocked, and a return request leaving stock unchanged until Store confirmation. Validate responsibilities, physical documentation, lot identity, quantity/date handling and the full-return limitation.

All synthetic recipes/methods/limits/transactions in tests are DEMO/UNAPPROVED and isolated. Tests do not approve real SOPs or company deployment. Existing ERP replacement/migration remains unauthorized.
