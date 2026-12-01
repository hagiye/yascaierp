# Phase 0 — Dependency plan, acceptance and test setup
Status: Phase 0 repository documents delivered; live-system discovery and executable Odoo QA setup blocked by D01/D02/D08. No later phase is implemented here.

| Master phase | Deliverable / prerequisite | Acceptance tests |
| --- | --- | --- |
| 0 | Inventory, requirements, contracts, policies, risks, isolated QA plan; obtain actual target | Reproducible evidence and owner decisions, no production mutation |
| 1 | Native ledger/security baseline after restored staging and Finance policies | T18–T23, T29 |
| 2 | Approved company-scoped masters, versions and business references | T23, T25, trace links |
| 3 | Receipt -> physical inspection -> lab -> restricted/approved quantity | T01–T03, T23, T25, T27 |
| 4 | Frozen gates, digital logs, final QA | T04–T06, T23 |
| 5 | Multi-source rework, quantity genealogy, controlled CoA | T06, T11–T12 |
| 6 | Approved expiry, five tasks and current-time dispatch QA | T07–T10 |
| 7 | Complaint/NCR/CAPA, documents/calibration/training | T13–T14 |
| 8 | Imports, landed costs, actual costs/WIP reconciliation | T16, T19, T27 |
| 9 | Weekly/monthly cash scenarios, budgets, no duplicate commitments | T18, T20–T22 |
| 10 | Maintenance and verified read-only gateway | T15–T17 |
| 11 | Approved HR/payroll and real KPI reporting | T24–T25, T28 |
| 12 | Complete regression, restore, training, approved pilot/rollback | T26–T30 plus all negative paths |

The master phases do not renumber or certify completion of implementation.md prompts 00–22. Preserve its review checkpoints after 04/07/09/12/14/16/18/21. Resolve architecture and sequence before application work. Phase 1 has unmet prerequisites; do not skip directly to advanced dashboards or silently create a parallel ERP.

## Reproducible QA setup
Current local commands in package.json: npm ci, npm run setup, npm run db:up, npm run db:generate, npm run db:validate, npm run lint, npm run typecheck, npm test, npm run build, npm run test:db. These are documented commands, not claims of execution today. Do not overwrite existing environment files or point fixtures at company databases.

apps/api/test/database/schema.test.ts rejects production and non-loopback database hosts, creates a unique local test database, applies migrations, tests integrity/HTTP flows and cleans up its fixture database. Use an isolated local PostgreSQL instance and approved sanitized fixtures. Review current uncommitted reporting migration before executing the complete existing suite. Do not apply a modified historical migration to a company database.

Odoo QA setup cannot be made executable against an unknown version: obtain approved source, dependency lock, licensed modules, sanitized backup/filestore, secrets via secure provisioning, dedicated company/user fixtures and version-compatible startup/test commands. Disable outbound mail, payments and machine control. Verify restore before integration tests. No Odoo command/model name is invented.

Each T01–T30 execution record must contain prerequisite, DEMO/UNAPPROVED fixture, steps/API request, expected/actual result, tester/time, evidence, defect and retest link. All are NOT RUN for this phase. Include concurrency/idempotency, negative permissions/company tests, rollback, financial rounding and no-future-check-required dispatch. Business owner acceptance is separate from automated success.

## Actual Phase 0 checks
Read master prompt and implementation playbook, inventoried source and existing changes, inspected schema, access policy and database test harness; observed Node/npm versions. A Node documentation check passed: exactly ten Phase 0 files, nonempty document structure, both local Markdown links resolved, and decisions D01–D11 present. git diff --check -- docs exited 0; it checks tracked diffs, while the Node check inspected the new files. Application lint/typecheck/tests/build/migrations, restore and live Odoo checks: not run for documentation-only work. No live capability is marked tested. No commit was made: Phase 0 live discovery remains blocked, and pre-existing application changes were not staged or included.

