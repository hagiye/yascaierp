# Phase 0 — QA specification questions
Status: pending QA/Production decisions. No operating limits or methods are approved by this document.

| Decision | Questions / evidence required | Proposed accountable owner | Blocker / date |
| --- | --- | --- | --- |
| D04 | For each of six products: approved BOM/SOP and revision, actual gate order, method, units, instrument/calibration, sampling, mandatory checks, tolerances, conditional applicability, independent reviewer | QA Manager + Production Manager | Blocks activation; date unassigned |
| D04 | Separate receiving physical form and lab form; custody, evidence, acceptance/hold/reject/retest, quantity splits and restricted locations; review separation | QA Manager + Warehouse Manager | Blocks incoming slice policy acceptance; date unassigned |
| D05 | Nine calendar months from which event? Product/spec applicability, month-end/leap-day rule, storage conditions and timezone; customer minimum life | QA Manager | Blocks expiry implementation acceptance; date unassigned |
| D05 | Exactly five scheduled checks: approved offsets/anchors, sampling, due windows, overdue/failure blocks and escalation; rules for early shipment | QA Manager | Blocks scheduler/dispatch acceptance; date unassigned |
| D05 | CoA fields, signer/delegation, methods/spec/results, batch and delivery linkage, PDF identity, revision/reissue/revocation | QA Manager + Sales | Blocks CoA acceptance; date unassigned |
| D04/D05 | Rework eligibility, all consumed source quantities/added lots, output/yield/loss, applicable retests, no automatic expiry reset | QA Manager + Production Manager | Blocks live rework; date unassigned |
| D06 | NCR/CAPA owners, due dates, effectiveness and closure evidence, complaint response rules, retention/training/calibration SOPs | QA Manager | Blocks governance acceptance; date unassigned |

The prompt's technical deviation concept does not authorize force-passing mandatory failed QC. Existing AGENTS.md prohibits a generic override. Preserve original results and block until an authorized disposition and required passing retests satisfy approved policy. Any policy conflict must be resolved before activation, not hidden in a UI control. DEMO/UNAPPROVED examples cannot authorize real production. QA and Production sign-off evidence must be recorded against exact versions.

