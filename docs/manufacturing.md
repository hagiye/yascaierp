# Manufacturing execution

Prompt 08 initializes execution on the **existing planned material-allocation batch**. Prepare the batch in Materials with approved BOM, template and final specification versions, then reserve and issue every frozen demand line. Open Manufacturing and select the batch. Initialization fails unless actual issue movements match issued reservations and the lots have complete independent incoming QC evidence. A stock balance or reservation alone is insufficient.

Initialization verifies the approved source against the saved template snapshot, creates its ordered stages and freezes every stage/final QC check. It does not select newer versions or duplicate the allocation batch. One full-item allocation remains supported; splitting allocations is not exposed.

Production starts the first eligible stage, records the operator, output quantity, completion time, exact Decimal process measurements, deviations and submission reason. Submissions are append-only records linked to the authenticated actor. The API accepts multiple process measurements; the minimal form has one optional measurement row. Completion must be between the server-recorded start and now.

Mandatory QC stages enter `AWAITING_QC`. Production cannot set an outcome or pass its mandatory inspection. A stage without mandatory QC/checks completes under its approved template without requiring an invented inspection. Starting any later stage requires all earlier stages to be passed, with complete independent reviewed evidence for every mandatory gate. Missing, pending, failed and numerically invalid pass evidence blocks progression even if a stage status has been spoofed. Open nonconformities and held/rejected batches block execution.

All actions use locked transactions, idempotency keys, append-only audit and persistent recipient notifications. Start/submit endpoints require `manufacturing.execute` and the frozen stage's operator role. Admin has inspection access without implied execution/QC approval authority.

## APIs

| Path (under `/api/manufacturing/batches`) | Action | Permission |
| --- | --- | --- |
| `/` | GET allocated batch queue | `manufacturing.read` |
| `/:id` | GET timeline, source snapshots, material issues, locks and execution records | `manufacturing.read` |
| `/:id/initialize` | POST initialize frozen execution | `manufacturing.execute` |
| `/:id/stages/:stageId/start` | POST start eligible stage | `manufacturing.execute` and frozen operator role |
| `/:id/stages/:stageId/submit` | POST append execution and submit to QC | Same as start |

Sample recipes, process measurements, methods and limits in isolated tests are DEMO/UNAPPROVED. No real production specification or SOP has been approved by software testing. Company deployment and replacement of the existing ERP remain unauthorized.
