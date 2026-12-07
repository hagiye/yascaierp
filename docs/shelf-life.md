# Shelf-life and dispatch controls

Manufacturing date means the successful final QA approval date in Africa/Nairobi, as requested by the business owner. It is derived from the immutable QA release timestamp, independently of production completion and Store receipt. Final QA approval requires a QA-entered expiry date later than this date. No sample shelf-life duration is assumed.

QA enters expiry in the final release form. Marketing sets the customer's minimum remaining days when creating a customer or through Customers & approved references. Changes require a reason, use existing Marketing permissions and create append-only audit evidence with prior/current values. Zero means no additional customer minimum; it never permits expired stock.

Shipping options exclude missing/invalid expiry, expired stock and lots below the customer's minimum. Eligible receipts are ordered by expiry, then receipt timestamp and identifier. The confirmation transaction independently validates dates against both actual shipment date and current date, preventing backdated expiry bypasses. Expiry day itself is blocked. Remaining days use Nairobi calendar dates; a lot exactly meeting the minimum is eligible.

The backend rejects picking later-expiring stock while an earlier eligible receipt for the same order item remains available. It processes submitted lines in expiry order so earlier stock can be exhausted within one shipment. Existing order-specific batch allocation remains in force; this feature does not reallocate stock across orders. QA release, Store receipt, quantity, concurrency and idempotency gates remain in force. Customer policy is read under a shared row lock during dispatch, coordinated with Marketing updates.

Manufacturing/expiry dates appear in QA history, picking and delivery notes. Dates are stored once on the linked QA release rather than duplicated on lots.

Migration: `202612040001_shelf_life`. Existing releases retain unknown expiry and are blocked from new dispatch. Historical shipments are preserved. No dates are fabricated and no edit/override path for immutable old approvals is introduced; legacy stock requires a separately authorized QA remediation workflow before it can ship. The database constraint applies to new approvals while allowing existing unknown history to remain.

Before live use, QA must approve actual expiry assignments and Marketing must confirm customer requirements. The minimum is measured at dispatch; transit-time/delivery-date guarantees are outside this change.

Verification on 7 December 2026: all seven focused backend tests and four Shipping UI tests passed. Coverage includes the exact customer minimum, Nairobi midnight, missing expiry, expiry day, expired stock, dates before manufacture, earliest-expiry ordering, direct service rejection of later-expiring stock and backdated expiry bypass attempts. The delivery-note test verifies manufacture/expiry dates remain visible to Finance. Database migration/integrity verification was attempted but could not connect to local PostgreSQL at port 55432; no migration was applied by this verification task.

Workspace lint, typecheck and build passed, with dependency annotation and bundle-size warnings during the web build. Prisma schema validation and whitespace checks passed. The full workspace test suite was not rerun; focused tests cover the changed behavior.
