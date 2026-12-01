# Incoming QC extension — adapted master prompt slice 1

On 30 November 2026 the user confirmed there is no Odoo repository available and explicitly authorized extending the existing React/NestJS MVP. This resolves D01 for local implementation only. The live Odoo system, its accounting ledger and machines remain outside this checkout. This slice implements the master prompt's first receipt-to-quality-release vertical slice; it does not certify completion of its financial baseline or subsequent phases and does not renumber implementation.md milestones.

## Workflow

1. Procurement records a Finance-approved purchase reference. Store receives an actual quantity using an approved non-demo incoming specification and records a restricted inspection location. Receipt, lot, frozen checks, stock movement, two pending tasks and notifications persist in the same transaction.
2. Store completes the physical receiving examination: packaging/seals, identity, visible contamination, quantity/damage and storage observations, timestamp, evidence reference, location and notes. Any negative observation fails the examination. Failure remains immutable and blocks laboratory entry and material consumption.
3. A QC Technician records the laboratory sample, instrument/reference, frozen required test results, units/methods, evidence and actual observation time. Sampling cannot precede the physical examination. Production, including users also assigned QC, cannot perform this review workflow.
4. A different QC Technician reviews the recorded laboratory results and explicitly supplies accepted and rejected quantities. The server determines PASS/FAIL from required results. Failed results cannot release any quantity. Accepted + rejected cannot exceed the received quantity; the remainder stays held. Zero acceptance is allowed and releases no stock.
5. Store can reserve/issue only the accepted balance. Physical on-hand continues to include held and rejected stock, preserving receipt quantities and movement history. A failed laboratory review creates a blocking NCR. A passing partial disposition creates a nonblocking restricted-quantity NCR so the approved portion can be consumed without treating the remainder as released.

For a receipt of 6, acceptance of 3 and rejection of 1 leaves 2 held. Available accepted stock starts at 3. After issuing those 3, physical on-hand is 3 (2 held + 1 rejected), and available stock is zero. Quantities use Decimal/numeric, never floating-point business arithmetic. Planning openings use the same accepted-balance calculation.

The partial lot retains the existing RELEASED status when some quantity is accepted; this label alone does not authorize its full quantity. Backend eligibility, accepted quantity and available balance govern every reservation/issue. The Incoming QC detail shows the accepted/held/rejected breakdown and both tasks. Do not infer unrestricted stock from the status label alone.

## API and permissions

- Existing POST /api/procurement/requests/:id/receipts now requires inspectionLocation.
- POST /api/incoming/lots/:id/physical-inspection requires procurement.receive plus a Store role independent of Production; request schema rejects client outcome/status injection.
- Existing measurements endpoint requires a physical PASS for new receipts.
- Existing review endpoint requires explicit acceptedQuantity/rejectedQuantity for new receipts and rejects the recording analyst as reviewer.
- Existing Incoming QC detail includes version, tasks, evidence, reviewer identity and quantity disposition.

Physical PASS/FAIL events use the existing durable notification policies and audit records, linked to the original material lot. Task updates, quantity updates and resulting events use the existing idempotent transaction mechanism and lot locks. Database checks preserve completed evidence, prohibit over-allocation and require quantity dispositions to match the completed laboratory task.

## Migration and compatibility

20261130120000_incoming_physical_quantity adds task records and versioned quantity controls. Existing lots remain incomingWorkflowVersion=0 with null acceptance/rejection quantities. No physical pass or quantity disposition is fabricated for them; their prior reviewed laboratory eligibility is preserved. All newly received API lots use version 1. New task history is retained, including failures. Deploy API/web/shared changes together after the new migration because the public contract adds required fields.

Empty-database verification also exposed existing updatedAt defaults in ProductionPlan and ReportDefinition that did not match Prisma. 20261130121000_align_timestamp_defaults removes those defaults in a forward migration. Historical migrations and existing values are preserved. No migration has been applied to the application's regular database or any company database during this task.

Verification additionally corrected two existing planning/time defects: PostgreSQL connections now explicitly use UTC, preserving actual inspection and forecast instants regardless of server timezone; MRP calendar buckets now advance by Nairobi calendar dates without repeating a prior UTC date. Dedicated persisted/time-boundary regressions accompany these fixes.

Rollback after new business activity requires matched code/database backup restoration or a reviewed forward correction; simply dropping quantity controls would expose restricted stock to old code. Never downgrade to old code against version-1 lots. Back up database and files, rehearse on staging, and reconcile received/accepted/held/rejected/issued quantities before activation.

## Limits and next dependencies

This is a local MVP extension. Company isolation, a complete financial ledger, CoA, shelf-life scheduling, pre-delivery QA, multi-source rework, controlled attachment storage, physical stock relocation and supplier return/disposal workflows remain separate work. Location is a recorded inspection-location reference, not a configured warehouse-location hierarchy. Held/rejected quantities remain physically on-hand and unusable; they are not silently written off or posted to a ledger.

Completed incoming examinations and dispositions have no overwrite or force-pass path. Controlled incoming retest/reclassification and physical-failure NCR handling beyond the persisted failed task/alert require a later authorized disposition workflow; this slice keeps those receipts restricted. Evidence references are retained but files are not uploaded by this slice. The physical form is a conservative fixed receiving checklist; product-specific laboratory criteria remain approved/versioned specifications. QA/Warehouse must approve the receiving SOP, real methods/limits, sampling and reviewer assignments before live use. DEMO/UNAPPROVED fixtures never authorize live production.

See the separate verification record for actually executed checks and remaining failures. No production deployment, machine access or Odoo integration occurred.
