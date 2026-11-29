# Customer forecasting and consolidated demand

Marketing records customer/product estimates, an optional approved contract reference, evidence, confidence, expected delivery and a canonical week or month. Weeks begin Monday; calendar boundaries use Africa/Nairobi. Contract schedules require a recorded approved reference but remain forecasts. Neither estimates nor demand snapshots authorize production, reserve stock or approve purchasing.

Every edit appends a numbered immutable ForecastRevision. Marketing explicitly reviews or rejects the latest revision. Draft/rejected revisions retain the previous reviewed version for planning. Quantity zero withdraws remaining estimated demand after review. Expected delivery changes remain visible in history. Consumed periods cannot move; create another line for a different bucket. Reviewed customer/product periods cannot overlap across weekly/monthly books, avoiding ambiguous consumption.

Confirmed order items match customer, product, stock unit, delivery period and, when specified, contract. Confirmation and review serialize through one advisory transaction lock. Review backfills matching existing confirmed items; subsequent orders consume in their confirmation transaction. Unique order-item consumption prevents duplicate offsets. Full confirmed quantities are retained even when they exceed the estimate; residual forecast is max(reviewed estimate minus consumed, zero). Shipping does not restore forecast demand: the original confirmation already consumed the estimate.

The explainable baseline uses actual confirmed delivery quantities in the last three completed periods. Each period must contain history; otherwise the result is explicitly INSUFFICIENT_HISTORY with no suggested quantity. It reports period totals, line counts and confidence, and requires manual Marketing drafting/review. It is not a seasonal or statistical accuracy claim.

Versioned DemandPlan snapshots combine actual unshipped confirmed quantities with residual reviewed forecasts. Overdue confirmed backlog remains included. Snapshot lines retain source order items/revisions, quantities, dates, customer references and product units. Repeatable-read snapshots are immutable; recomputation creates another plan. Stock, purchasing and production authorization remain separate.

The Forecasting screen provides a week/month grid, source order links, residual-share meter with exact table quantities, draft/revise/review controls, revision histories, baseline evidence and demand-plan creation. HTTP APIs under `/api/forecasting` expose list/options/baseline/plans and Marketing-only creation/revision/review. Only Marketing or Production creates consolidated plans. Notifications commit with audit and related changes; missing recipients remain pending for retry.

Production SOPs and real commercial/supplier assumptions still require business validation. Synthetic test fixtures are DEMO/UNAPPROVED and isolated; nothing is deployed to company systems.
