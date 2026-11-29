# Prompt 02 data model and invariants

The persistence foundation contains 46 Prisma models. This milestone adds schema, migrations and database tests only. No business API, login, seed, production approval or migration from the existing ERP is implemented or authorized.

## Conventions

All records have database-generated UUID primary keys (`gen_random_uuid()`) and `createdAt` stored as PostgreSQL `timestamptz(6)`. A timestamp represents an instant; clients display it in their configured timezone. No floating-point database columns are used. Quantities/money use `numeric(20,6)`, yields `numeric(18,9)`, conversion factors `numeric(24,12)`. Use Prisma Decimal or decimal strings at boundaries; never JavaScript number arithmetic for business values. Currency codes accompany monetary amounts.

Every foreign key uses restrictive delete/update behavior. Referenced business history is retained rather than cascaded away. Code/reference uniqueness, version/line numbering, request idempotency keys, foreign-key indexes and status/date queue indexes are defined in Prisma. Application state records carry concurrency versions where needed. These columns support future compare-and-swap transactions; they do not automatically increment or provide stock concurrency control by themselves.

Custom PostgreSQL CHECK constraints reject negative quantities/balances, zero conversion factors and nonfinite numbers (including numeric NaN). Bounds ensure reserved quantities never exceed on-hand stock and on-hand never exceeds the recorded lot quantity. Movement quantities are signed, finite and nonzero; each movement quantity is in its linked lot's unit. Conversion operations must explicitly convert to that unit before posting.

## Record families

| Records | Purpose and relationships |
| --- | --- |
| User, RoleAssignment | One user with multiple named roles; unique user/role assignment, grant actor and revocation timestamp. New users default inactive. Development-only marker; no accounts seeded. ADMIN and QA_MANAGER remain separate enum values. Authentication and assignment history actions arrive in Prompt 03. |
| Unit, UnitConversion | Shared unit registry and directional positive Decimal conversion factors; unique from/to pair and no self-conversions. Dimension compatibility and conversion policy belong to backend validation. |
| Customer, ContractReference | Customer master with customer-scoped contract/purchase-order references, document link and optional approval evidence. |
| Product, RawMaterial, Supplier | Canonical masters. Products have six independent category enum values and a default unit. Raw material has its own unit. No recipes or category data seeded. |
| SalesOrder, OrderItem | Order references one customer and one contract belonging to that customer. Multiple ordered product lines, quantities, units, optional pricing/currency, deadline and requirements. Unique order line numbers and request idempotency key. |
| BomRevision, BomLine | Product-specific revision, base quantity/unit, yield, material lines and units. Separate QA and Production approval actors/timestamp; default draft and demo-only. |
| ProductionTemplateVersion, StageDefinition | Product-specific versioned instructions, ordered stages, responsible role, mandatory QC flag and optional stage QC specification. Multiple stages may reuse the same versioned specification. |
| QCSpecification, QCCheckDefinition | Versioned incoming-material, stage or final specification. Exactly one subject: raw material for incoming, product for stage/final. Checks preserve method, sample rule, kind, limits/expected qualitative value, unit and reviewer role. |
| MaterialRequest, MaterialRequestLine | Order-linked demand; each line points to an order item, chosen BOM, material, quantity/unit and need date. |
| PurchaseRequest, PurchaseRequestLine, BudgetApproval | Supplier request, unique purchase reference, lead-time components, demand linkage, per-line estimated costs and currency. Finance decisions append numbered attempts with reviewer, amount, reason and idempotency. A demand line can be procured through multiple purchase lines. |
| GoodsReceipt, GoodsReceiptLine, RawMaterialLot | Actual receiving events with actor/time, purchase-line trace and quantities. A purchase line supports partial receipts and a receipt line supports split lots. Lots start quarantined. |
| StockReservation, RawStockMovement | Reservation joins a raw lot, demand line and batch. Append-only signed movement journal records actor, reason, reservation/batch and optional reversal of an earlier movement. Reservation and movements have unique idempotency keys. |
| ProductionBatch, BatchStage | Many batches per order item; each batch references the exact BOM/template versions and freezes JSON BOM/template snapshots. Each stage references its source definition and freezes name, order, instructions, mandatory QC and responsible role. Mutable execution status is separate from immutable instruction fields. |
| FrozenQCCheck | Immutable per-subject criteria. Incoming checks reference a raw lot; stage checks reference batch and stage; final checks reference batch. All reference the source check/specification version and copy method, limits, unit, expected value, sample rule, mandatory flag and reviewer role. Criteria must match the source when inserted. |
| QCAttempt, QCResult, QCReview | Separate inspection attempts, per-frozen-check evidence/results and authorized-review records. Incoming, stage and final subjects have consistent shape and unique attempt numbering. Results reference only frozen checks belonging to the same inspection subject. A review is appended separately, so the original failed evidence is never edited. |
| Nonconformity, Disposition, ReworkAuthorization | Failure evidence links to an attempt. Dispositions append HOLD/REJECT/AUTHORIZE_REWORK/RESOLVE decisions with actor/reason. A rework authorization references the matching disposition and batch and records rework/retest instructions. Retests link back to that authorization. |
| QARelease, FinishedGoodsLot | Append-only QA decisions reference batch and final specification; at most one approved release per batch. Every finished lot has a required batch and approved release belonging to that same batch. The lot's product/order item are derived from the batch, avoiding duplicate master records. |
| PreDeliveryTransfer, PreDeliveryReceipt | Lot transfer requests and actual Store receipts with quantities, location, discrepancy reason and actor/time. Partial receipts are separate immutable rows. |
| Shipment, ShipmentItem, FinishedStockMovement | Multiple shipments per order, multiple lines per shipment, each line linked to an order item and an actual Store receipt. The receipt establishes eligible lot identity. Split shipments can consume the same receipt. Finished movements link to receipt/shipment line and lot. |
| OutboxEvent, Notification | Event facts, deduplication key, due time, lease/retry/error fields and delivery state. Notifications reference an event and explicit recipient with their own deduplication key and read/acknowledgement timestamps. No worker/policy/delivery implementation in this milestone. |
| AuditEntry | Append-only actor/action/time, prior/current JSON state, reason and entity type/UUID. Entity references in audit/outbox are polymorphic identifiers, intentionally not foreign keys to every domain table; services must validate them. |

## Order-to-shipment lineage

```mermaid
erDiagram
    Customer ||--o{ ContractReference : owns
    Customer ||--o{ SalesOrder : orders
    ContractReference ||--o{ SalesOrder : supports
    SalesOrder ||--|{ OrderItem : contains
    OrderItem ||--o{ ProductionBatch : produces
    BomRevision ||--o{ ProductionBatch : freezes
    ProductionTemplateVersion ||--o{ ProductionBatch : freezes
    ProductionBatch ||--o{ BatchStage : executes
    BatchStage ||--o{ FrozenQCCheck : requires
    FrozenQCCheck ||--o{ QCResult : measures
    QCAttempt ||--o{ QCResult : records
    QCAttempt ||--o| QCReview : reviewed
    ProductionBatch ||--o{ QARelease : decisions
    QARelease ||--o{ FinishedGoodsLot : identifies
    FinishedGoodsLot ||--o{ PreDeliveryTransfer : transfers
    PreDeliveryTransfer ||--o{ PreDeliveryReceipt : receives
    PreDeliveryReceipt ||--o{ ShipmentItem : supplies
    OrderItem ||--o{ ShipmentItem : fulfills
    SalesOrder ||--o{ Shipment : ships
    Shipment ||--|{ ShipmentItem : contains
```

These cardinalities describe intended business records; draft orders/shipments may initially have no lines. Each shipment line follows:

`ShipmentItem -> PreDeliveryReceipt -> PreDeliveryTransfer -> FinishedGoodsLot -> QARelease + ProductionBatch -> OrderItem -> SalesOrder -> ContractReference`.

Cross-parent triggers reject a line for another order item, release for another batch, stage from another template, contract from another customer, reservation for another material/demand, result from another frozen checklist, and specification from another subject. Foreign keys alone would not prevent these mismatches. Stable relationship identities prevent later reparenting that would invalidate recorded traceability.

## History and version protection

PostgreSQL triggers reject UPDATE and DELETE on QC attempts/results/reviews, frozen checks, nonconformities, dispositions, rework authorizations, QA decisions, budget decisions, receipts, stock journals, shipment lines and audit entries. Correct mistakes with new attempts, dispositions, receipts/corrective movements or compensating audit facts. Partial unique indexes prevent duplicate final/incoming attempt numbers, duplicate final/incoming frozen source checks, duplicate reversals and multiple approved releases for one batch.

Approved definition content and its children cannot be edited; retire an approved definition or create a new version. Approved definitions require non-demo status, both named approval actors and approval time. Source checks/stages already frozen into execution cannot be edited. Draft definition completeness is validated by future approval services; frozen qualitative criteria require a nonempty expected value, quantitative criteria require a unit and at least one bound. Lower bounds cannot exceed upper bounds. Batch snapshots and stage instructions cannot be edited after capture. Source identities and version numbers are stable.

Stock lot balances are mutable projections with bounds; append-only movement rows are the evidence. Transactional services must keep both synchronized. Outbox event identity and payload remain immutable while delivery bookkeeping can change. The database owner can still perform privileged administration: a least-privilege application database role and backup/restore operations belong to pilot hardening.

## Workflow invariants to implement in later requested milestones

This schema is not a production authorization engine. NestJS services must enforce these rules transactionally and test direct API attempts when those actions are introduced:

- Only active, approved, non-demo BOM/template/QC definitions authorize live production. Capture complete source snapshots/checklists at batch creation. Draft structural test fixtures must never be used in real operations.
- Production cannot confirm its own mandatory QC. Only authorized QC reviewers confirm passes, and only QA_MANAGER can approve final release; ADMIN has no implied QA authority. All mandatory results, failure dispositions and complete traceability must be checked before advancing/releasing.
- Record immutable failed evidence, resolve blocking nonconformities and authorize rework before retesting. Approved release evidence must reflect the exact final criteria used.
- Finance spending authorization requires a valid Finance decision before purchase commitment. Receipt/supplier/material validation and incoming QC release precede usable stock.
- Use transactions with row locks or conditional version/balance updates for reservations, issues, receipts, releases and shipments. Prevent double reservation, duplicate movements, overshipping, overreceipt and cumulative lot/release allocations beyond authorized quantity. Simple row CHECK constraints do not enforce aggregate sums across child records.
- Shipment requires released stock actually received by Store. Lines here require a Store receipt and same-batch approved release, but transition authority, stock availability and cumulative fulfillment checks still belong to shipment services.
- Insert audit and outbox events in the same transaction as business transitions. Apply recipient policies, role filtering, retry/leases and deduplication in later notification services. Idempotency keys must be stable for retries and must validate repeated-request payload consistency.

Forecasting, committed production planning, reporting and attendance records are deliberately deferred to their later prompts. Existing core records will be referenced rather than duplicated.

## Migrations and tests

`202611260001_initial_business_schema` creates enum types, 46 models, indexes and foreign keys inside a transaction. `202611260002_integrity_guards` adds PostgreSQL-only checks, partial indexes and triggers inside a second transaction. Apply with `npm run db:migrate`; never replace these guards with `prisma db push`. Future schema changes require new migrations; do not edit applied files.

The migration approach follows [Prisma 7 migration guidance](https://www.prisma.io/docs/orm/v7/prisma-migrate/getting-started): generate the initial SQL with `prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script`, then preserve explicit SQL for database features not represented in the Prisma schema. Prisma's drift check covers representable schema objects; trigger/check behavior is tested separately.

Run `npm run test:db` with local PostgreSQL running. The suite reads `apps/api/.env` (or `TEST_DATABASE_ADMIN_URL`), refuses production mode/nonlocal hosts, creates a randomly named empty `yascai_schema_test_*` database, applies both migrations, redeploys, checks drift, exercises constraints and Prisma relation traversal, then disconnects and drops only its own temporary database. It requires local CREATEDB authority. The default application database is not populated with fixtures. Every fixture is explicitly labeled DEMO/UNAPPROVED and is not evidence of production approval or implemented workflow gates.

## Prompt 03 extension

Migration `202611260003_authentication` adds two models (48 total): `AuthSession` for hashed-token server sessions, CSRF token, user, absolute expiry and revocation; `LoginThrottle` for durable hashed-key attempt windows. Existing business migrations are unchanged. Login/logout write transactional audit records. Session identity/token/expiry are immutable and revoked sessions cannot be reactivated. See [authentication](authentication.md) for backend permission policy, credential handling, development-only seeding and remaining pilot controls.

## Prompt 04 extension

Migration `202611260004_product_definitions` adds `RawMaterial.demoOnly`, stage-specific QC code families and the append-only DefinitionReview model (49 domain models total). A QC family is now unique by product/material, code, scope and version, preserving existing DEFAULT-code records. Separate QA/Production review evidence records authorize final status changes. Submitted content is immutable, and demo/incomplete definitions cannot authorize live production. See [product definitions and required business review](product-definitions.md) for lifecycle, API and stage configuration details. The Prompt 04 business-owner checkpoint remains awaiting actual YASCAI QA/Production sign-off.

## Prompt 12 shipping extension

Migration `202611280012_shipping` reuses Shipment/ShipmentItem and append-only stock movements. It adds a managed marker and vehicle reference, immutable versioned OrderFulfillmentEvent records and physical return request/receipt/line evidence. Confirmed quantities determine order fulfillment; Store-confirmed complete physical returns restore original quantities once and retain reversed shipment documents. Database guards enforce receipt/release dependencies, quantity bounds and atomic order/movement evidence. See [shipping](shipping.md).

## Prompt 13 forecast extension

Migration `202611280013_forecasting` adds CustomerForecast, ForecastLine, ForecastRevision, ForecastReview, ForecastConsumption, DemandPlan and DemandPlanLine. They reference existing customer, contract, product, unit and order-item identities. Append-only histories, unique per-order-item consumption, canonical Nairobi periods, actor checks, reviewed-period overlap checks and matching confirmed-source consumption guards preserve forecast evidence. Plan lines contain immutable confirmed-open or forecast-residual quantities with their source references. See [forecasting](forecasting.md).

## Prompt 11 pre-delivery extension

Migration `202611280011_pre_delivery` adds the managed transfer marker, immutable transfer identities/quantities, receipt movement uniqueness and release/quantity/authority guards. Existing FinishedGoodsLot, PreDeliveryTransfer/Receipt and FinishedStockMovement records provide actual Store inventory, with no duplicate domain records. New stock starts at zero on hand; only transactional Store receipt adds availability. See [pre-delivery](pre-delivery.md).

## Prompt 10 final release extension

Migration `202611280010_final_release` adds append-only FinalProductionRecord and final Production/attempt/specification-version links on inspections and QA decisions. Historical Production participation prevents self-review/release after role changes. Database guards preserve closed evidence and check current final measurements, approved stages, quantity/packaging and resolved NCs before approval. Corrections append records; prior inspections cannot authorize corrected output. See [final release](final-release.md).

## Prompt 09 quality extension

Migration `202611280009_stage_quality` adds reviewed-measurement predicates and database guards for initialized stage transitions, independent QC reviews and QA dispositions. Existing immutable QCAttempt, QCResult, QCReview, Nonconformity, Disposition and ReworkAuthorization records hold numbered retests and corrective-action history. StageExecution with kind REWORK records completion before retest. Nonconformity resolution is append-only and requires a subsequent independently reviewed authorized retest; it never rewrites the failed inspection. See [quality gates and mandatory QA checkpoint](quality.md).

## Prompt 08 execution extension

Migration `202611280008_manufacturing` adds immutable execution initialization time and the append-only StageExecution ledger (actor, operator, exact quantity/measurements, completion, deviations and reason). Existing allocated batches, ordered BatchStage and FrozenQCCheck models are reused. Snapshot/source equality, actual issue movements and independent reviewed QC evidence gate execution in locked backend transactions. See [manufacturing](manufacturing.md).

## Prompt 07 procurement extension

Migration `202611270007_procurement_receiving` adds `PurchaseRequest.workflowManaged` and `version`, a frozen `RawMaterialLot.incomingSpecificationId` relation, and unique incoming attempt numbers. It reuses existing suppliers, demand lines, purchases, Finance decisions, receipts, stock movements, frozen criteria, inspections, reviews and nonconformities. Legacy purchase records remain preserved and excluded from the managed workflow APIs.

Database guards enforce independent active Finance approval of the exact immutable landed budget/currency, valid managed purchase transitions, approval before purchase reference/receipt, receipt quantity bounds, approved incoming specifications and complete independent incoming QC before lot release. API transactions lock purchase/lot rows and serialize shortage commitments; idempotency, append-only audit and transactional notifications protect the whole action. Received quantity is distinct from QC-usable quantity. See [procurement workflow, limitations and business checkpoint](procurement.md).
## Prompt 06 material allocation extension

`MaterialRequest.sourceItemId` uniquely identifies the accepted order item covered by frozen demand. `bomSnapshot` stores the revision and Decimal calculation inputs, including conversion factors. `batchId` uniquely links its planned allocation batch. New fields remain nullable for pre-existing structural fixtures. New API-created requests always supply the source item and snapshot. Request-to-item/order and request-to-batch snapshot consistency are checked in PostgreSQL.

Migration `202611270006_material_allocation` adds these relations, immutable demand quantities/snapshots, frozen planned batch quantity and a unique partial index preventing more than one ISSUE movement for a reservation. Existing append-only movement/audit protections remain. Reservation and issue actions lock the request before the raw lot; read models use repeatable-read snapshots. See [material workflow](materials.md).

