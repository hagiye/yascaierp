# Final inspection and independent QA release

After every frozen production stage has an authorized pass and blocking stage nonconformities are resolved, Production submits final finished quantity, completion time, packaging confirmation/reference, product lot identity confirmation/reference and deviations. This is an append-only FinalProductionRecord. Quantity must be positive and cannot exceed the last recorded production-stage output. Incomplete packaging/identity may be recorded honestly but cannot be released.

The **QC** queue includes final laboratory/application inspections once final Production evidence exists. An independent QC Technician records complete measurements against the exact approved FINAL checklist frozen on the batch, with sample, method, instrument/reference, timestamp and evidence links. A separate explicit review derives PASS/FAIL on the server. Final attempts bind the exact Production record and approved checklist version. Methods and acceptance limits must come from actual YASCAI QA/Production sign-off, not sample test values.

Open **QA Release** for the dossier: material requirements, issued lots/movements and actual quantities; frozen BOM/template/final specification; production deviations; every stage's QC, failed evidence, dispositions and retests; final packaging/identity records and final QC attempts. The dossier is read from a consistent database snapshot. Displayed units are the actual stored units. Server decisions recheck all authority and release gates transactionally.

Only an independent active QA_MANAGER may approve. ADMIN alone has no authority. A Production participant cannot approve/review their own batch after changing roles: production participation and audit history are checked as well as current roles. The decision records actor, timestamp, reason/review notes, exact quantity, specification ID/version, Production record ID and final QC attempt ID. A unique approved release and locked/idempotent requests prevent duplicate approval.

Approval requires every frozen stage passed with complete independent mandatory QC, approved non-demo source definitions, all blocking NCs resolved, positive actual finished quantity, confirmed packaging/identity, complete issued-material/incoming-QC traceability and reviewed PASS on the **current** final Production record. A prior passing final attempt cannot authorize corrected output.

REQUEST_CORRECTION creates immutable QA history, holds the batch and permits a new Production record plus new final QC; earlier records/attempts remain visible. A final QC failure creates a blocking NC and holds the batch. QA can HOLD, REJECT or authorize documented processing/retest instructions. Production records the authorized final rework, QC creates a new linked immutable retest and QA resolves the NC after its reviewed pass. A passing retest alone leaves the NC blocking release. REJECT closes the batch with retained evidence. No force-pass or generic override exists.

Released batch state and production/QC evidence cannot be silently edited. Release does not make goods shipment eligible: controlled Store receipt is the next milestone.

## APIs (all under `/api/qa`)

| Path | Purpose / authority |
| --- | --- |
| `/batches`, `/batches/:id` | GET release queue / full dossier; `qa.read` |
| `/final-inspections`, `/batches/:id/final` | GET final QC queue / subject; `qc.read` |
| `/batches/:id/production-record` | POST actual final Production/packaging evidence; `manufacturing.execute` |
| `/batches/:id/final/measurements` | POST exact frozen measurements; `qc.review` and independent QC Technician |
| `/batches/:id/final/review` | POST explicit server-derived decision; same QC authority |
| `/batches/:id/final/nonconformities/:ncId/disposition` | POST QA failure disposition/resolution; `qa.release` and independent QA Manager |
| `/batches/:id/decision` | POST APPROVE, REJECT or REQUEST_CORRECTION; same QA authority |

All writes require strict Zod inputs, reason, idempotency key, authenticated session and origin/CSRF protection. Audit/outbox/recipient notifications persist with the transition; failure rolls back the business decision for retry. Database guards also enforce final record linkage, approval authority, frozen QC, quantity and packaging evidence, stage passes and unresolved NC holds.

The business-owner reviews after Prompts 04, 07 and 09 remain awaiting actual sign-off. No real SOP, recipe or QC threshold has been approved by automated tests. Synthetic fixtures are DEMO/UNAPPROVED and isolated. No company deployment or existing ERP replacement/migration is authorized.
