# Mandatory stage QC and failure handling

Open **QC** for persisted stage inspections, then select a submitted stage. Methods, sample rules, limits and mandatory flags come from the exact approved checklist frozen at batch initialization. Real YASCAI specifications require signed QA/Production approval; all synthetic test methods/values are DEMO/UNAPPROVED.

An independent QC Technician records sample identity, instrument/reference, observation time, exact numeric or qualitative measurements, the frozen method reference, evidence reference and optional HTTPS attachment links. Attachments are references, not uploaded files. The server compares observations to frozen bounds/expected values. Every mandatory result must exist. Missing/unapproved definitions or incomplete frozen criteria block review. Production, including combined Production/QC accounts, cannot record or confirm mandatory QC. Admin has no implied review authority.

Recording results leaves the stage awaiting review. A separate explicit QC review derives PASS/FAIL on the server; the request cannot supply its outcome. PASS permits progression only when there are no unresolved blocking nonconformities. FAIL holds the batch, marks the stage QC_FAILED, creates an immutable blocking nonconformity and notifies Production and QA.

QA Manager records HOLD, REJECT or AUTHORIZE_REWORK with reason. Rework needs both processing and retest instructions. Production records completion of that authorized work; it enters AWAITING_RETEST and cannot pass the inspection. A new numbered immutable QC attempt links the authorization. Prior attempts/results/reviews remain unchanged. A subsequent PASS leaves the batch held until QA records RESOLVE for its blocking nonconformities. Resolution is rejected without a subsequent independently reviewed authorized retest. REJECT closes the batch for further execution. There is no force-pass or generic override endpoint.

## API

All paths require authenticated sessions, origin/CSRF checks on writes, strict Zod input and server permission checks. Actions carry a reason and idempotency key. Mutations lock the batch and atomically persist state, evidence, audit and notifications. Database guards independently check controlled stage passes, review authority and disposition authority.

| Path under `/api/quality` | Methods / permission |
| --- | --- |
| `/stages` | GET stage queue; `qc.read` |
| `/batches/:id/stages/:stageId` | GET frozen checklist and attempt/disposition history; `qc.read` |
| Same subject + `/measurements` | POST measured evidence; `qc.review` and independent QC Technician |
| Same subject + `/review` | POST explicit server-derived review; same authority |
| Same subject + `/nonconformities/:ncId/disposition` | POST QA decision; `qa.release` and independent QA_MANAGER |
| Same subject + `/submit-rework` | POST completed authorized rework; `manufacturing.execute` and frozen operator role |

If all stages pass with no blocking NC, the batch becomes AWAITING_QA. Final inspection/release belongs to Prompt 10. Incoming-material failed-lot disposition remains outside this stage-QC workflow.

## Required business checkpoint after Prompt 09

**Awaiting actual YASCAI QA Manager sign-off on gate behavior.** Demonstrate a submitted stage with pending QC, a failed measurement, blocked next-stage API attempt, QA hold/rework decision, completed rework, new passing retest, retained failed evidence and QA resolution. Confirm named authority, mandatory check applicability, actual methods/limits and disposition responsibilities. Automated software checks do not provide business approval or authorize live production.
