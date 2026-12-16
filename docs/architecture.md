# ERP Architecture

## Runtime

- Monorepo: [apps/web](../apps/web), [apps/api](../apps/api), [packages/shared](../packages/shared)
- Frontend: React, Vite, TypeScript, React Router, TanStack Query
- API: NestJS with feature modules, Zod shared contracts and server permission guards
- Persistence: PostgreSQL with Prisma
- Deployment: Docker/Nginx pilot package; no production deployment is authorized

## Feature modules

The API currently assembles these modules in [app.module.ts](../apps/api/src/app.module.ts):

- Authentication and sessions
- Catalog/specifications
- Orders
- Materials
- Procurement
- Manufacturing
- Quality/release
- Warehouse
- Shipping
- Forecasting
- Dashboard
- Reports
- Accounting
- Attendance
- Customer care
- QMS
- Maintenance
- Sales/HR extensions

## Transaction boundaries

Critical transitions use database transactions, row locks or version/idempotency protection. The existing stock, quality and shipment services must remain the authoritative ledgers; future modules must not create parallel stock or financial projections.

Business mutations should:

1. Validate a shared Zod/DTO boundary.
2. Check server-side permissions and tenant scope.
3. Lock or compare the authoritative rows.
4. Update linked business records in one transaction.
5. Add append-only audit evidence.
6. Publish a transactional workflow/outbox event.
7. Use idempotency keys to make retries stable.

## Data lineage

The source chain remains:

`Customer -> ContractReference -> SalesOrder -> OrderItem -> MaterialPlan/Request -> StockLot/Movement -> ProductionBatch -> QCAttempt/Result/Release -> FinishedGoodsLot -> PreDeliveryReceipt -> ShipmentLine -> CustomerInvoice`

Post-delivery lineage adds:

`Shipment -> CustomerComplaint -> Investigations -> RMA/Recall -> Recovery/Disposition -> CAPA -> CustomerResponse`

Mission-critical genealogy must use foreign keys rather than polymorphic IDs where the referenced entity is known.

## Identity and authorization

The current shared policy is role-based. It does not yet prove company/branch isolation or workflow-delegation boundaries. Sensitive transitions must remain guarded by explicit role permission plus domain checks.

## Events

Persistent notifications/outbox are the durable channel. Live transport is optional. Workers must support retry, lease, deduplication and monitoring. Email/SMS is not claimed until configured.

## Attachments

Attachments are controlled-domain documents. Storage must validate type/size, protect access URLs and retain actor/time evidence. Object storage integration remains an infrastructure decision.

## Architecture exclusions

- No machine direct-control integration
- No live Odoo integration
- No hardcoded tax or payroll policy
- No real-production BOM/QC authorization
- No production deployment or live financial posting
