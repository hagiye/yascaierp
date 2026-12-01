# Phase 0 — Financial posting and reconciliation policy
Status: standalone accounting implementation added on 2026-12-01; Finance configuration and live-use acceptance remain required.

The user explicitly clarified on 2026-12-01 that Odoo is a feature benchmark only, with no integration. This supersedes the earlier Odoo-authoritative-ledger restriction for this local application. The standalone module provides its own double-entry ledger, invoices/bills, settlements, bank matching and period locks. No Odoo connection or existing-system migration is implemented. Finance must configure company currency, precision, chart and tax accounts; no local tax rates are assumed. See [accounting](accounting.md) for boundaries.

| Source lifecycle | Finance decision required | Required reconciliation |
| --- | --- | --- |
| Receipt, quarantine, bill | Ownership/recognition date; inventory/interim/payable treatment; rejected stock and partial acceptance | Quantity and valuation by location/status versus stock GL |
| Material issue/conversion/output | Cost method, WIP recognition, labor/overhead allocation, yield/scrap/variance and completion timing | Opening WIP + consumption + conversion - output - losses = closing WIP |
| Imported lot/landed costs | Freight/duty/FX allocation basis and subsequent adjustments | Allocated total equals approved source costs and postings |
| Delivery/invoice/returns | COGS recognition, revenue/tax/credit-note timing and reversal links | Delivered quantities, valuation, revenue and AR control |
| Collections/vendor payments | Clearing accounts, partial settlement, FX/rounding and bank statement matching | Customer/supplier open items versus AR/AP; bank ledger versus statement |
| Budget/cash forecast | Company/cost-center periods, thresholds, commitment stages, scenario dates/confidence | No duplicate plan/PO/bill/payment outflow; forecasts never authorize spending |
| Period close/adjustment | Lock dates, approval and reversal permissions | Trial balance, balance sheet and P&L tie to posted journal items |

Quality availability and accounting valuation are separate dimensions. Quarantine does not by itself erase inventory value, and QA release must not manufacture a duplicate valuation entry. Exact debit/credit accounts and timing remain unapproved.

Before live acceptance: Finance supplies approved posting examples for local/import receipts, partial QA acceptance, reject/return, rework, scrap, invoice/credit, advances/partial payments and foreign currency. Prove balanced entries, source uniqueness, prohibited backdating, auditable reversals and cross-company denial. Cost/kg and margins require final attributable costs, not estimate-only figures. 13-week weekly and 12-month monthly cash views must use expected payment/collection dates, base/downside/upside scenarios and one remaining obligation across document progression.

