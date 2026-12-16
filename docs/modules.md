# Module Inventory

## Working or substantially implemented

| Module | API evidence | React evidence | Status |
|---|---|---|---|
| Authentication | `src/auth` | `Auth.tsx` | Implemented; role policy is still the primary scope |
| Catalog | `src/catalog` | `Catalog.tsx` | Implemented demo-gated product/BOM/QC management |
| Orders | `src/orders` | `Orders.tsx`, `NewOrder.tsx` | Implemented core confirmed-order workflow |
| Forecasting | `src/forecasting` | `Forecasting.tsx` | Implemented persisted forecasts/consumption |
| Materials | `src/materials` | `Materials.tsx` | Implemented demand/reservation/issue |
| Procurement | `src/procurement` | `Procurement.tsx` | Implemented purchase/receipt review with limitations |
| Manufacturing | `src/manufacturing` | `Manufacturing.tsx` | Implemented stage/QC/rework paths |
| Quality | `src/quality`, `src/release` | `Quality.tsx`, `Release.tsx` | Implemented stage/final release gates |
| Warehouse/pre-delivery | `src/warehouse` | `PreDelivery.tsx` | Implemented receipt/availability pilot flow |
| Shipping | `src/shipping` | `Shipping.tsx` | Implemented partial shipment and traceability |
| Notifications | `src/orders/notifications.ts` | `Notifications.tsx` | Implemented persistent recipient-scoped notifications |
| Reports | `src/reports` | Enterprise reporting UI | Implemented pilot screen/PDF/XLSX/schedule surfaces |
| Accounting | `src/accounting` | `Accounting.tsx` | Implemented local ledger workflows; rules require review |
| Attendance | `src/attendance` | Enterprise attendance UI | Implemented reviewed-record pilot summaries |
| Customer care | `src/customer-care` | `CustomerCare.tsx` | Implemented complaint/RMA/recall pilot service |
| QMS | `src/qms` | `QualityManagement.tsx` | Implemented selected CoA/CAPA/calibration/recall workflows |
| Maintenance | `src/maintenance` | `Maintenance.tsx` | Implemented register/plans/work orders/spare issue |
| Sales/HR extensions | `src/sales-hr` | `SalesHr.tsx` | Implemented quotation/credit/collection/payroll-preview workflows |

## Partial or policy-blocked modules

- Signed contract and negotiation lifecycle
- Dedicated approved RMP lifecycle
- RFQ/import and landed-cost commitment
- Shelf-life schedule configuration and enforcement UI
- Complete recall/return customer remedy UI
- Full CAPA/document/audit/calibration control
- Production-grade accounting/tax/payroll policy
- External notification delivery
- Durable scheduled workers
- Attachment object storage
- Multi-company and branch isolation
- Read-only plant automation gateway

## Placeholder policy

Demo values and seed fixtures remain `DEMO/UNAPPROVED`. They must not authorize formulas, limits, purchase commitments, QA release or shipments in a real operation.
