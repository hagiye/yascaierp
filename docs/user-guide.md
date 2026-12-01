# Pilot user guide

This guide is for demonstration and UAT users. All recipes, BOM ratios, quality limits and fixtures are **DEMO/UNAPPROVED** unless YASCAI QA and Production have separately signed and imported approved specifications.

## Sign in

Use only accounts provisioned for the pilot. Development passwords are not valid in production mode. Session inactivity is bounded by `SESSION_TTL_SECONDS`.

## Role workspaces

| Role | Primary workspace |
|---|---|
| MARKETING | Customers, orders and forecasting |
| PRODUCTION | Accepted orders, batches and stage execution |
| STORE | Availability, reservations, receipts and pre-delivery |
| PROCUREMENT | Suppliers and purchase requests |
| FINANCE | Budget approvals |
| QC_TECHNICIAN | Incoming/stage/final measurements and reviews |
| QA_MANAGER | Dispositions and final batch release |
| DISPATCH | Shipment and controlled returns |
| GENERAL_MANAGER | Executive dashboards and reports |
| ADMIN | Administration only; not a QC or QA approver |
| HR/SUPERVISOR/EMPLOYEE/PAYROLL_REVIEWER | Attendance workflows |

Do not assume that menu visibility grants authority. The API independently validates permissions.

## Demonstration workflow

1. Marketing creates a confirmed order and approved contract reference.
2. Production accepts or requests clarification.
3. Store verifies demand and released stock.
4. Procurement/Finance processes shortages independently.
5. Production initializes and executes only an approved frozen batch definition.
6. QC reviewers complete stage and final checks; production does not approve mandatory QC.
7. QA Manager reviews traceability and authorizes release.
8. Store receives released goods into pre-delivery inventory.
9. Dispatch allocates received lots and prints shipment records.

## Evidence and corrections

Measurements, failures, rework, corrections and release decisions create append-only records. Do not enter actual recipes or limits until YASCAI QA/Production approvals exist. Use review notes and external evidence references to distinguish pilot evidence from validated production evidence.
