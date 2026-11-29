# Product catalog, BOM versions and quality templates (Prompt 04)

## Local demonstration

```powershell
npm run db:up
npm run db:migrate
# Use existing Prompt 03 accounts; run seed:dev only if accounts do not exist.
npm run seed:catalog
npm run dev
```

Sign in at http://127.0.0.1:5173/login and open **Products & Specifications**. Existing development credentials remain in ignored `apps/api/.dev-accounts.json`; catalog seeding does not rotate passwords. Catalog seeding is explicit, localhost-only and refused unless `NODE_ENV=development`.

The seed creates six independent product configurations with the exact illustrative routes from implementation.md:

| Product | Illustrative ordered stages (all DEMO/UNAPPROVED) |
| --- | --- |
| Labeling Adhesive (Casein-based) | Material QC; weighing; hydration; mixing; conditioning; screening; final application test; packaging |
| Corrugation and Pasting Starch | Material QC; weighing; carrier phase if applicable; secondary starch; blend; condition; bond/application test; packaging |
| Sizing Starch | Material QC; recipe selection; dispersion; cooking/treatment if applicable; adjustment; stabilization; sizing test; packaging |
| Lamination Adhesive | Incoming QC; formulation; mixing; dispersion; conditioning; filtration; laminate bond test; packaging |
| Wood Adhesive | Incoming QC; grade selection; charging; blending; conditioning; screening; wood bond test; packaging |
| PET Adhesive | Incoming QC; application selection; mixing; conditioning; property adjustment; screening; PET adhesion/compatibility test; packaging |

Each product has one demo BOM, one demo production template, eight separate stage QC specification families and one final QC specification. There are 48 stages and 54 QC specification versions in total. All are drafts with `demoOnly=true`; no actual acceptable numeric QC ranges or process parameters are seeded. The BOM's 1-unit base, 1-unit placeholder line and yield factor 1 are **DEMO/UNAPPROVED example quantities**, not formulations. The single placeholder raw material is also explicitly `demoOnly=true`. Stock unit KG is demonstration configuration and must be confirmed for actual SKUs.

Every stage is shown as a mandatory QC gate only to demonstrate configuration; YASCAI must validate applicability and actual gate placement. Instructions, qualitative expected values, methods and sampling rules explicitly say DEMO/UNAPPROVED and require replacement with signed-off source data. No ISO approval, validated manufacturing method or chemical tolerance is claimed.

Seeding uses transactionally recorded per-product outbox markers. Repeating it preserves existing versions and does not duplicate definitions, reset approvals or edit submitted records. The seed refuses conflicting existing product/unit/material configuration.

## User interface

- Catalog cards open product detail, with separate BOM versions, production routes and QC specifications.
- Version selectors preserve access to earlier definitions. BOM viewers show exact Decimal quantities and units; routes show ordered instructions, responsible roles and mandatory QC flags; stage buttons open the linked QC version. QC tables show qualitative or quantitative criteria, method, sampling, limits, unit, mandatory flag and reviewer role.
- Authorized authors can add product masters and clone a definition as its next draft. Clones retain content, links and demo designation; approvals never carry over. Full BOM/checklist content editors are not included in this viewer milestone. Validated APIs accept separately authored complete definitions using actual source data; they are not an automatic demo-to-live conversion.
- Real drafts support submit/review, separate Production and QA approvals, rejection with reason/evidence and immutable review history. No review/approve controls are offered for demo definitions. Admin can maintain drafts but cannot approve on behalf of either specialist department.

## API and validation

All routes use the existing session, permission and CSRF guards. DTOs and inputs are exported from `packages/shared/src/catalog.ts`. Quantities, yields and limits use **decimal strings**, never JSON floating-point numbers. Create/action payloads require a UUID `idempotencyKey`; repeat the same key and payload after uncertain network outcomes. Reusing a key for different content or another actor returns 409.

| Method/path | Purpose | Permission |
| --- | --- | --- |
| `GET /api/products` | Product master list (maximum 500) | `catalog.read` |
| `GET /api/products/options` | Existing units and active material references | `catalog.read` |
| `GET /api/products/:productId` | Product, all BOM/template/QC versions and review history | `catalog.read` |
| `POST /api/products` | Create product master | `catalog.write` |
| `POST /api/products/:productId/boms` | Create next BOM draft with material lines | `catalog.write` |
| `POST /api/products/:productId/specifications` | Create next version of a stage/final QC code family | `catalog.write` |
| `POST /api/products/:productId/templates` | Create next route draft with linked stage criteria | `catalog.write` |
| `POST /api/products/:productId/definitions/:kind/:id/clone` | Copy as new draft; retain demo flag | `catalog.write` |
| Same prefix, `/submit` | DRAFT to IN_REVIEW for non-demo definitions | `catalog.write` |
| Same prefix, `/approve-production` | Record Production review | `catalog.approve-production` |
| Same prefix, `/approve-qa` | Record QA review | `catalog.approve-qa` |
| Same prefix, `/reject` | Reject pending version; specialist role rechecked in service | `catalog.write` plus active QA/Production role |

`kind` is BOM, TEMPLATE or QC. Action bodies require a nonempty reason; approve/reject also require a signed-source `evidenceReference`. There are no endpoints to overwrite content, toggle a demo version into a real version, replace approval evidence or force approval.

All ten roles can read the shared product catalog. PRODUCTION, QA_MANAGER and ADMIN can create drafts; only PRODUCTION can provide the Production sign-off, and only QA_MANAGER the QA sign-off. Each department can decide once per version, and two different people must approve. A user with both roles cannot sign for both departments. Production cannot submit its own mandatory execution QC passes through this configuration module; inspection execution remains a later milestone.

New QC specifications use a stable code per product/scope and incrementing version. This permits, for example, weighing QC v2 to coexist with mixing QC v1. Mandatory stage definitions require linked same-product STAGE specifications with mandatory checks. A route cannot enter review until its linked specifications are approved/non-demo. Final specifications are separate FINAL records.

Validation requires complete qualitative/quantitative checks, explicit method/sampling criteria, QC_TECHNICIAN reviewer role, positive exact BOM values, nonduplicated materials/check codes, valid units, ordered bounds and active materials. A real BOM cannot reference a demo material. Unknown approval fields are rejected. Actual ingredients/units/methods and numeric ranges must come from YASCAI; no real materials are invented to make a demo appear production-ready.

## Transactions and database safeguards

Per-product row locks serialize version allocation and decisions; each mutation appends its audit row and outbox event in the same transaction. Request deduplication is tied to actor, operation and payload. Separate products keep independent version sequences.

Migration `202611260004_product_definitions` adds the QC code family, raw-material demo marker and append-only `DefinitionReview` records with department, actor, decision, time, reason and evidence. Submitted/rejected/approved content is immutable. Parent approval columns require matching immutable review evidence; direct draft-to-approved updates are rejected. Role assignments are checked when review evidence is inserted.

The reusable `assertProductionEligible` helper verifies a selected approved non-demo BOM, template, final QC specification and mandatory stage dependencies before future batch-creation transactions. A PostgreSQL trigger independently rejects transition from PLANNED into live batch states when the BOM/template/mandatory QC are unapproved or demo, or the BOM uses demo/inactive material. A PLANNED batch is not authorization to manufacture. Existing live batches retain frozen source identities; this milestone does not implement batch creation/execution APIs or replace later order/material/QC/release gates.

The first three migrations are unchanged. Use migrations, not `prisma db push`, so SQL history protections remain present. Prisma schema drift checks do not cover every trigger; database tests exercise the actual protections.

## Required business-owner checkpoint after Prompt 04

**Status: awaiting YASCAI QA and Production review. No real specification has been signed off or approved by this implementation.**

QA and Production must review all six example routes and supply/confirm:

1. Actual SKU/grade list, stock units, BOM ingredients, exact quantities, base/yield conventions and approved revision references.
2. Stage order, applicability, instructions, equipment, processing parameters and SOP/document references.
3. Mandatory gate placement; laboratory/application methods, instruments, units, sampling identity/frequency and qualitative or numeric acceptance criteria.
4. Final application/packaging requirements and final QC specification for each product.
5. Named authorized reviewers and signed evidence references for each real BOM, QC specification and production template.

The walkthrough is catalog -> product -> BOM/version -> production route -> linked stage QC -> final QC -> review history. Create real definitions only from the supplied signed source data; approve QC dependencies before the route. Do not promote demo fixtures. Business-owner sign-off is not inferred from passing software tests.
