# Standalone accounting

Scope authorized 1 December 2026: Odoo is a feature benchmark only. No Odoo integration or production data migration. The earlier integration-only restriction is superseded by this explicit request.

## Using the module

Open Accounting from the sidebar. FINANCE can configure and operate the ledger and close periods. ADMIN and GENERAL_MANAGER have read access only; other roles have no accounting access. Existing procurement budget approval remains separate.

1. Under Manage, choose Company setup. Enter company name, ISO currency and decimal precision (0?6). Currency and precision are immutable after setup.
2. Add Finance-approved accounts: RECEIVABLE, PAYABLE, BANK, CLEARING, REVENUE, EXPENSE and TAX as applicable; ASSET, LIABILITY and EQUITY support opening/adjusting journals. No sample chart or tax rates are installed.
3. Create invoice or supplier bill. Select an existing customer/supplier. Bills require the supplier invoice reference, unique per supplier. Optional sales-order/purchase-request links are checked for partner ownership and authorization. Enter net amount and explicit approved tax amount/account. UI supports one line; API supports up to 100.
4. Post the draft using a receivable/payable control account. Invoice: debit AR, credit revenue/tax. Bill: debit expense/asset/tax, credit AP. Posting is atomic; subsequent corrections require reversal. Cancel incorrect drafts before period closing.
5. Register partial/full payments against posted documents. Customer receipt debits clearing and credits AR; supplier payment debits AP and credits clearing. Overpayment, duplicate references and concurrent over-settlement are blocked. A fully allocated document remains IN_PAYMENT until every payment is bank matched.
6. Add signed bank transactions manually (positive receipt, negative payment). Match to an unmatched payment with the same bank account, direction, exact amount and a statement date no earlier than payment. Reconciliation debits/credits bank against clearing. Payment and statement matching is one-to-one. PAID requires full allocation and all payments matched.
7. Review ledger and trial balance. Reverse unpaid invoices/bills or manual journals in an open period; the original entry remains. Settled-document reversals are blocked until a future credit/refund workflow is available.
8. Close through a date with a reason. Closing rejects outstanding drafts, unmatched statement lines and unmatched payments through that date. Locks only advance; no reopening or override endpoint. Existing unpaid posted AR/AP can carry forward. New postings, bank lines and reversals through the locked date are blocked.

## API and controls

GET /api/accounting returns a Zod-validated persisted snapshot. POST /api/accounting/commands takes `{key: UUID, command: ...}` using the shared discriminated command schema. Session authentication, CSRF and backend permissions apply. Same key/content/actor returns the original result; changed content/actor conflicts. Money travels as strings, uses Prisma Decimal and PostgreSQL numeric(24,6), and must fit configured precision without silent rounding.

All writes serialize through a transaction advisory lock, including period closing. Posted ledger entries/lines, payments, account definitions and command receipts are immutable in PostgreSQL. Deferred constraints enforce balanced entries. Invoice/bill histories, audit records, notification outbox and idempotency receipt commit together. ACCOUNTING_CHANGED uses the existing durable Finance notification worker.

## Limits requiring follow-up

This is a single legal entity and single base currency pilot, not Odoo feature parity or statutory certification. No foreign exchange, automatic tax calculation, tax filing/e-invoicing, automatic stock valuation/COGS, bank feeds/file import, split/bulk statement matching, bank-fee reconciliation, credit notes/refunds, payment cancellation, full statutory financial statements, automatic retained earnings/year-end journals or multi-company access is implemented. AR/AP outstanding balances and due dates are available in Documents; an aging report is not yet implemented. Manual journals deliberately cannot target AR/AP control accounts, preserving subledger reconciliation. The current snapshot is unpaginated and intended for pilot-sized data.

Period close is an irreversible posting-date lock with reconciliation gates, not a statutory year-end close. Bank matching confirms recorded transactions; it does not verify bank statement opening/closing balances. Finance must validate chart, tax handling, opening balances, recognition, document numbering and closing policies before live use. No production deployment was performed.

## Purchasing controls

Procurement records a unique formal PO reference against the Finance-approved purchase request and records supplier acknowledgement once, with actor, timestamp and terms-confirmation reason. The existing request and its lines remain the authoritative purchase record; standalone PO revisions, supplier transmission and a dedicated PO document generator are not implemented.

Supplier bills linked to a purchase require the same supplier and company currency, an authorized PO, Finance approval and supplier acknowledgement. Every bill line must identify a PO line and match its unit price and exact quantity-times-price amount. Cumulative quantities across existing draft/posted bills and repeated lines in the new bill cannot exceed the PO quantity or goods received by the bill date. Unlinked drafts can be recorded for investigation but cannot post or be paid. Matching uses received quantity, independently of incoming QC release; this does not authorize use of quarantined materials.

Matching and payments run under the accounting transaction lock with idempotency, audit and outbox evidence. Cancelled or reversed bills no longer consume billable quantity. No variance tolerance or payment override is supplied. Finance must confirm this exact-match policy before live use.

Verification on 7 December 2026: nine focused accounting/purchasing backend tests passed. The database HTTP regression now expects an unmatched bill to be blocked and cancelled. Database verification was attempted but local PostgreSQL refused connections on port 55432; migration and HTTP integration results remain unverified. No new migration is required for these matching fixes.

All 13 purchasing UI tests, workspace lint, typecheck, build, Prisma validation and whitespace checks passed. The web build reported dependency annotation and bundle-size warnings. The full workspace test suite was not rerun; verification targeted purchasing and accounting behavior.

## Inventory valuation and production costing

The Costing tab supports Finance allocation of posted actual material, freight and duty debits to raw lots, and labor/overhead debits to batches. Actual issue movements transfer proportional lot value to WIP; the final issue receives the rounding residual. Landed costs freeze after the first costed issue. Scrap transfers WIP to expense. Completion transfers remaining WIP to finished inventory only for QA-released batches with all actual issues costed and reconciled output quantity. Rates use the batch unit, so cost/kg is available for kg batches. Automatic shipment COGS and subsequent landed-cost adjustments remain unsupported.

Commands use the accounting transaction lock, idempotency key, audit and outbox. Cost history is immutable. Posting dates must follow the underlying receipt/issue and cost evidence and respect closed periods. Finance must confirm attributable source costs and account selection before closing a batch; the system cannot establish whether all supplier or conversion charges have arrived.

Resume verification on 7 December 2026: all eight focused costing tests passed. Added a regression rejecting issue valuation before landed-cost evidence. Database migration verification was attempted but PostgreSQL at localhost:55432 refused connections; Docker startup failed because its daemon was unavailable. No migration was applied in this resume.

Workspace lint, typecheck, build, Prisma schema validation and diff whitespace checks passed. All 49 API unit tests passed. The wider frontend suite reported a Shipping test failure, so the complete workspace test run is not green. Build emitted bundle-size and dependency annotation warnings. This resume also repaired an existing missing closing brace in accounting document creation and removed an unused customer-care type import required for lint.

## Migration

Accounting migrations include 202612010001_standalone_accounting and 202612020001_actual_costing. Run npm run db:validate and npm run db:migrate against the authorized local/pilot database, then restart the API. No historical migrations are changed by this work. See accounting-verification.md for earlier executed checks.

Benchmark references: [Odoo accounting](https://www.odoo.com/documentation/19.0/applications/finance/accounting.html), [bank reconciliation](https://www.odoo.com/documentation/19.0/applications/finance/accounting/bank/reconciliation.html), [year-end closing](https://www.odoo.com/documentation/19.0/applications/finance/accounting/reporting/year_end.html).
