# Procurement, Finance and incoming stock

Prompt 07 implements shortage -> purchase request -> independent Finance decision -> purchase reference -> Store receipt -> incoming QC -> usable stock. Manufacturing execution remains Prompt 08.

## Workflow

1. Production accepts an order and freezes its BOM material demand through Materials. Procurement selects an uncovered need and an active supplier. A request records the stock-unit quantity, need date, currency, estimated unit price, **total landed cost for each line**, and supplier manufacturing, shipping, customs and incoming inspection calendar days. The request detail back-schedules an estimated latest order date and flags dates already past.
2. Finance approves or rejects the exact submitted landed budget and currency. The request creator cannot approve their own request, including with combined Procurement/Finance roles. Pending and rejected requests cannot authorize purchases. Submitted content, lines and decision history are immutable. A rejected need may be submitted as a new linked request.
3. Procurement records a unique purchase/import reference only after approval. This records a commitment; it does not place an external supplier order or process payment.
4. Store records actual partial or complete receipts in the material's stock unit. Receipt requires a recorded approved purchase and an approved, non-demo incoming specification for the same material. Every receipt creates a linked quarantined lot, an immutable stock movement and a complete frozen checklist. Concurrent and repeated requests cannot over-receive or duplicate stock.
5. A QC Technician records sample identity, instrument/reference, observation time, measurements and evidence references. The server derives results from the frozen quantitative bounds or expected qualitative values. Recording measurements leaves stock quarantined. A separate explicit QC review confirms the server-derived decision; Production cannot perform incoming inspection or review even with an additional QC role. ADMIN has no implied Finance, receiving or QC authority.
6. All mandatory checks must pass before release. Failure preserves results and review, creates a blocking nonconformity and retains quarantine. Store reservation/issue APIs independently check complete reviewed incoming evidence. Receipt or an unreviewed PASS cannot reduce a usable-stock shortage.

Actions require reasons and idempotency keys, with session, origin and CSRF checks. Changed content or another actor cannot reuse a key. Audit, outbox and notifications persist with the business transaction; a notification insertion failure rolls back the transition. Retry delivery is deduplicated and retains events awaiting active recipients.

Open **Procurement** for requests, supplier entry and receiving, **Finance Approvals** for the pending budget inbox, and **Incoming QC** for received lots and specification versions. Money is returned only to Finance readers or Procurement request authors; Store receives operational purchase details without price or budget fields. UI visibility does not grant backend authority.

## APIs and authority

All paths below use `/api` and require authentication.

| Path | Methods / purpose | Permission |
| --- | --- | --- |
| `/procurement/options` | GET uncovered needs and suppliers | `procurement.request` |
| `/procurement/suppliers` | POST supplier | `procurement.request` |
| `/procurement/requests` | GET list / POST request | `procurement.read` / `procurement.request` |
| `/procurement/requests/:id` | GET linked request, decisions and receipts | `procurement.read` |
| `/procurement/requests/:id/budget-decision` | POST Finance approval/rejection | `finance.approve` and independent actor |
| `/procurement/requests/:id/authorize-purchase` | POST purchase reference | `procurement.request` |
| `/procurement/requests/:id/receipts` | POST actual receipt | `procurement.receive` (Store) |
| `/incoming/options`, `/incoming/specifications`, `/incoming/specifications/:id` | GET specification data | `incoming.read` |
| `/incoming/specifications` | POST new versioned draft | `catalog.write` |
| `/incoming/specifications/:id/submit` | POST submit draft | `catalog.write` |
| `/incoming/specifications/:id/approve-production` | POST Production sign-off | `catalog.approve-production` |
| `/incoming/specifications/:id/approve-qa` | POST QA sign-off | `catalog.approve-qa` |
| `/incoming/specifications/:id/reject` | POST specialist rejection | `catalog.write` and Production/QA role |
| `/incoming/lots`, `/incoming/lots/:id` | GET received lots and frozen evidence | `incoming.read` |
| `/incoming/lots/:id/measurements`, `/incoming/lots/:id/review` | POST incoming evidence / review | `qc.review` and independent QC Technician |

Incoming specifications follow draft, review and separate named Production/QA approval with evidence references. New versions preserve earlier definitions; demo definitions cannot enter approval or authorize stock. The UI authors one mandatory check per new specification; the validated API supports multiple checks. Procurement's form submits one shortage line; the API supports multiple lines.

## Limits

Lead times are configurable request assumptions, not validated supplier promises. No exchange-rate conversion, external purchasing, accounting posting or supplier payment integration is claimed. Time-phased receipts/MRP remain Prompt 14. Receipts use stock units; alternate receipt-unit conversion, returns, cancellation, corrective receipts and over-receipt exceptions have no mutation endpoints here.

Failed incoming lots remain blocked; disposition/rework/retest is not implemented by this milestone. Their purchase quantity remains committed, so replacement buying requires a future controlled workflow rather than bypassing the quarantine. Pending commitments prevent duplicate purchasing but do not count as usable stock. Existing records are preserved with `workflowManaged=false`; the new operational APIs expose managed purchases only. Store eligibility continues checking reviewed incoming evidence for legacy lots.

## Required business-owner checkpoint after Prompt 07

**Awaiting actual YASCAI Store, Procurement and Finance review. Software tests do not constitute business sign-off.**

Demonstrate an accepted order with a material shortage, submitted purchase request, rejected-budget block, independent approval, purchase reference, partial Store receipt, failed quarantined lot, and passing reviewed lot reducing the shortage. Reviewers must validate departmental responsibilities, named approval authority, landed-cost/currency interpretation, import lead-time assumptions, receipt units and discrepancy handling. QA and Production must supply and sign off actual incoming methods and acceptance limits before real use. All synthetic recipes, methods and bounds in tests are DEMO/UNAPPROVED and confined to the disposable test database.

The existing three-month Ashwa Technologies support context remains unchanged. No company deployment, ERP replacement or migration is authorized by this milestone.
