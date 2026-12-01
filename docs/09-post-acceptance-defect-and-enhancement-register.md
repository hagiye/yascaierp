# Phase 0 — Post-acceptance register and decisions
Date: 2026-11-30. Status: open. Named owners have not been assigned; roles below are proposed accountable owners. Decision dates are UNASSIGNED, not invented deadlines. No item is a verified live defect without reproduction.

| ID | Finding / classification | Owner | Evidence needed | Blocker status | Decision date |
| --- | --- | --- | --- | --- | --- |
| D01 | Target decision resolved for local MVP: user explicitly authorized extending this checkout after confirming no Odoo path | User / repository sponsor | Conversation: "no path", followed by "yes extend" in response to adapting to React/NestJS | Resolved for MVP extension only; live Odoo integration remains unverified | 2026-11-30 |
| D02 | Installed Odoo capabilities unknown / unverified concern | IT + Ashwa technical lead | Version/edition, standard/custom module states including pre_mrp/mrp_staging, licenses, dependencies, ORM map and sanitized staging | Blocks live inventory and test setup | UNASSIGNED |
| D03 | Accounting/treasury policies and reconciliations unknown / unverified concern | Finance Manager | Chart, journals, valuation/recognition, taxes/currencies, locks, posting examples, cash/budget policies and signed reconciliations | Blocks financial implementation/acceptance | UNASSIGNED |
| D04 | Physical/lab split, partial release and complete rework not established locally / new enhancement | QA + Production + Warehouse | Approved product SOPs, gate methods/limits, quantity dispositions, sampling and rework rules | Blocks live QC activation | UNASSIGNED |
| D05 | CoA, expiry, five checks and pre-delivery QA absent from inspected local model / new enhancement | QA Manager + Sales/Dispatch | Approved CoA, product expiry calendar, five-event plan, customer and dispatch rules | Blocks shelf-life/CoA/dispatch acceptance | UNASSIGNED |
| D06 | Target segregation/company roles and QMS governance unverified / unverified concern | IT owner + QA + HR/Finance | Groups/ACLs/record rules, role assignments, approval thresholds, retention and closure policies | Blocks security/governance acceptance | UNASSIGNED |
| D07 | Windows/maintenance interface unknown / unverified concern | Plant Engineer + equipment vendor | Supported interface/export, protocol sample, device clock, topology, parts/manpower and read-only permissions | Blocks gateway and maintenance integration | UNASSIGNED |
| D08 | Restore and company-controlled QA environment unknown / unverified concern | Company IT owner | Sanitized database/filestore, backup custody, restore proof, RPO/RTO and approved test environment | Blocks staging and migration acceptance | UNASSIGNED |
| D09 | Support deadline, ownership and access unknown / unverified concern | Management + contract owner | Signed contract dates, three-month support context, company privileged access and exit/hosting terms | Blocks contractual attribution and live handover | UNASSIGNED |
| D10 | Operational benefit baselines unavailable / unverified concern | Department heads + Finance | Windows/denominators/source data for logs, cycle time/yield, traceability, maintenance, cash and notifications | Blocks quantified benefit claims; documentation can proceed | UNASSIGNED |
| D11 | Notification/reporting changes already dirty / unverified concern | Repository maintainer | Ownership, review, migration state and current test evidence | Blocks declaring these changes complete or committing them as this work | UNASSIGNED |

## Classification and closure
Use verified defect only with reproducible expected/actual behavior and contractual/SOP reference. Configuration gap requires verified supported capability and incorrect/missing settings. Usability gap requires observed user evidence. New enhancement requires approved scope. Unverified concern remains pending evidence. No screenshot alone establishes absence.

Closure records must include named owner, agreed decision date, classification, approved remedy/scope, test evidence, staging result, business acceptance and residual risk. Unknowns in all Phase 0 documents reference this register; absence of a date is explicit and prevents treating the decision as approved.

UAT was signed off and the previous implementation fully paid. Use post-acceptance remediation, not withholding past acceptance. The support period was reported as three months remaining at assessment; no exact contractual deadline is asserted.


## Accounting scope clarification ? 2026-12-01

The user requested standalone accounting and clarified that Odoo is a benchmark only, with no integration. D02 is no longer a prerequisite for this local accounting implementation. D03 remains open for Finance configuration, posting-policy acceptance and local statutory requirements. Earlier references to an authoritative Odoo ledger are superseded for the local accounting module; no production migration is authorized.
