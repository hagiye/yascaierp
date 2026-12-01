# Phase 0 — Business requirements
Status: proposed requirements from prompt.md; not approved contractual scope.

| ID | Requirement and acceptance anchor | Proposed owner | Dependency |
| --- | --- | --- | --- |
| BR01 | One authoritative ledger; balanced posting, AR/AP/bank/stock/WIP reconciliation, locked periods (T18–T22) | Finance | D01, D03 |
| BR02 | Receipt creates separate physical and lab tasks; pending/failed stock unusable; partial release conserves quantity (T01–T03) | Warehouse + QA | D02, D04 |
| BR03 | Approved frozen product criteria; three confirmed gates, failed/pending/missing checks block server transitions (T04–T06) | Production + QA | D04 |
| BR04 | Multi-source rework with added lots, quantity edges, no circular genealogy or duplicate consumption (T11–T12) | Production + QA | D04 |
| BR05 | Approved final release and versioned CoA; five policy-derived inspections; expiry and current due checks enforced at dispatch (T06–T10) | QA + Dispatch | D05 |
| BR06 | Complaint/CAPA ownership, deadlines, containment, evidence and effectiveness closure (T13–T14) | QA + Sales | D06 |
| BR07 | Maintenance plans, parts/manpower/calendar/cost and read-only replay-safe machine events (T15–T17) | Maintenance + Plant Engineer | D07 |
| BR08 | Forecast commitments progress plan/PO/bill/payment without duplication; 13-week and 12-month scenarios | Finance + Procurement | D03 |
| BR09 | Role/company backend controls, audited transitions and recipient-scoped durable notifications (T23, T25) | IT + department owners | D06 |
| BR10 | Source-reconciled KPI drilldowns, controlled payroll links, restored staging and cross-module regressions (T24, T26–T30) | CEO + HR + IT | D02, D03, D08 |

All six products require independent versioned configurations. The reported temperature/pH/temperature sequence, nine-month shelf life and five-check cadence remain pending approval. No test limits, tax/payroll rates or operating recipes are invented.

Existing UAT was signed off and the implementation fully paid. These requirements do not retrospectively alter acceptance or establish vendor liability. The remaining support period was reported as three months at assessment; the actual contract deadline is unknown (D09). No baseline savings or uptime percentages are claimed. Measurements need owner, window, source, denominator and non-overlapping cost treatment (D10).

