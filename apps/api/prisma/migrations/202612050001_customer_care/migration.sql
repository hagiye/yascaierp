CREATE TYPE "ComplaintStatus" AS ENUM ('RECEIVED','TRIAGED','ASSIGNED_QA_AND_PRODUCTION','INVESTIGATING','AWAITING_DISPOSITION','CONTAINMENT_OR_RECALL','RESOLUTION_IN_PROGRESS','CAPA_VERIFICATION','CUSTOMER_RESPONSE','CLOSED','REOPENED');
CREATE TYPE "ComplaintSeverity" AS ENUM ('LOW','MEDIUM','HIGH','CRITICAL');
CREATE TYPE "ComplaintDispositionKind" AS ENUM ('NO_DEFECT','INFORMATION','TECHNICAL_SUPPORT','RETURN','REPLACEMENT','CREDIT','REFUND','RECALL','REWORK','DISPOSE');
CREATE TYPE "InvestigationStatus" AS ENUM ('ASSIGNED','IN_PROGRESS','COMPLETE','ESCALATED');
CREATE TYPE "ReturnAuthorizationStatus" AS ENUM ('REQUESTED','RECEIVED','INSPECTING','QUARANTINED','DISPOSED','REWORKED','RESTOCKED','CLOSED');
CREATE TYPE "RecallStatus" AS ENUM ('DRAFT','PENDING_APPROVAL','APPROVED','ACTIVE','CLOSED','CANCELLED');
CREATE TYPE "CapaStatus" AS ENUM ('DRAFT','OPEN','EFFECTIVENESS_CHECK','CLOSED','REJECTED');
CREATE TYPE "RecallNoticeStatus" AS ENUM ('PENDING','SENT','ACKNOWLEDGED','UNRESPONSIVE');

ALTER TYPE "MovementKind" ADD VALUE IF NOT EXISTS 'RETURN_RECEIPT';
ALTER TYPE "MovementKind" ADD VALUE IF NOT EXISTS 'RETURN_DISPOSITION';

CREATE TABLE "CustomerComplaint" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  "reference" TEXT NOT NULL UNIQUE,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "status" "ComplaintStatus" NOT NULL DEFAULT 'RECEIVED',
  "severity" "ComplaintSeverity" NOT NULL DEFAULT 'MEDIUM',
  "customerId" UUID NOT NULL REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "shipmentId" UUID REFERENCES "Shipment"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "orderId" UUID REFERENCES "SalesOrder"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "batchId" UUID REFERENCES "ProductionBatch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "ownerId" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "quantity" DECIMAL(20,6) NOT NULL,
  "allegedIssue" TEXT NOT NULL,
  "evidenceJson" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "reportedAt" TIMESTAMPTZ(6) NOT NULL,
  "promisedResponseAt" TIMESTAMPTZ(6) NOT NULL,
  "disposition" "ComplaintDispositionKind",
  "dispositionReason" TEXT,
  "dispositionAt" TIMESTAMPTZ(6),
  "closureReason" TEXT,
  "closedAt" TIMESTAMPTZ(6),
  "version" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "CustomerComplaint_quantity_positive" CHECK ("quantity" > 0)
);
CREATE INDEX "CustomerComplaint_status_severity_reportedAt_idx" ON "CustomerComplaint"("status","severity","reportedAt");
CREATE INDEX "CustomerComplaint_customerId_idx" ON "CustomerComplaint"("customerId");
CREATE INDEX "CustomerComplaint_shipmentId_idx" ON "CustomerComplaint"("shipmentId");
CREATE INDEX "CustomerComplaint_batchId_idx" ON "CustomerComplaint"("batchId");
CREATE INDEX "CustomerComplaint_ownerId_idx" ON "CustomerComplaint"("ownerId");

CREATE TABLE "ComplaintInvestigation" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "complaintId" UUID NOT NULL REFERENCES "CustomerComplaint"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "department" TEXT NOT NULL,
  "ownerId" UUID NOT NULL,
  "dueAt" TIMESTAMPTZ(6) NOT NULL,
  "status" "InvestigationStatus" NOT NULL DEFAULT 'ASSIGNED',
  "checklistJson" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "findings" TEXT,
  "rootCause" TEXT,
  "completedAt" TIMESTAMPTZ(6),
  CONSTRAINT "ComplaintInvestigation_complaint_department_key" UNIQUE ("complaintId","department")
);
CREATE INDEX "ComplaintInvestigation_ownerId_idx" ON "ComplaintInvestigation"("ownerId");
CREATE INDEX "ComplaintInvestigation_status_dueAt_idx" ON "ComplaintInvestigation"("status","dueAt");

CREATE TABLE "ReturnAuthorization" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  "reference" TEXT NOT NULL UNIQUE,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "complaintId" UUID NOT NULL REFERENCES "CustomerComplaint"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "shipmentId" UUID REFERENCES "Shipment"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "finishedLotId" UUID REFERENCES "FinishedGoodsLot"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "expectedQuantity" DECIMAL(20,6) NOT NULL,
  "receivedQuantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
  "location" TEXT NOT NULL DEFAULT 'DEMO/UNAPPROVED QUARANTINE',
  "status" "ReturnAuthorizationStatus" NOT NULL DEFAULT 'REQUESTED',
  "reason" TEXT NOT NULL,
  "receivedAt" TIMESTAMPTZ(6),
  "dispositionReason" TEXT,
  "actorId" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ReturnAuthorization_quantity_positive" CHECK ("expectedQuantity" > 0 AND "receivedQuantity" >= 0)
);
CREATE INDEX "ReturnAuthorization_complaintId_idx" ON "ReturnAuthorization"("complaintId");
CREATE INDEX "ReturnAuthorization_shipmentId_idx" ON "ReturnAuthorization"("shipmentId");
CREATE INDEX "ReturnAuthorization_status_idx" ON "ReturnAuthorization"("status");

CREATE TABLE "RecallCase" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  "reference" TEXT NOT NULL UNIQUE,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "complaintId" UUID REFERENCES "CustomerComplaint"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "severity" "ComplaintSeverity" NOT NULL,
  "status" "RecallStatus" NOT NULL DEFAULT 'DRAFT',
  "reason" TEXT NOT NULL,
  "scopeJson" JSONB NOT NULL,
  "scopeSnapshot" JSONB NOT NULL,
  "scopeVersion" INTEGER NOT NULL DEFAULT 1,
  "approvedById" UUID,
  "approvedAt" TIMESTAMPTZ(6),
  "closedAt" TIMESTAMPTZ(6),
  "closureReason" TEXT
);
CREATE INDEX "RecallCase_status_severity_idx" ON "RecallCase"("status","severity");
CREATE INDEX "RecallCase_complaintId_idx" ON "RecallCase"("complaintId");

CREATE TABLE "RecallAffectedShipment" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "recallId" UUID NOT NULL REFERENCES "RecallCase"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "shipmentId" UUID NOT NULL REFERENCES "Shipment"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "deliveredQuantity" DECIMAL(20,6) NOT NULL,
  "recoveredQuantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
  "dispositionQuantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
  "unrecoveredReason" TEXT,
  CONSTRAINT "RecallAffectedShipment_recall_shipment_key" UNIQUE ("recallId","shipmentId"),
  CONSTRAINT "RecallAffectedShipment_quantity" CHECK ("deliveredQuantity" >= 0 AND "recoveredQuantity" >= 0 AND "dispositionQuantity" >= 0)
);
CREATE INDEX "RecallAffectedShipment_shipmentId_idx" ON "RecallAffectedShipment"("shipmentId");

CREATE TABLE "RecallCustomerNotice" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "recallId" UUID NOT NULL REFERENCES "RecallCase"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "customerId" UUID NOT NULL REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "status" "RecallNoticeStatus" NOT NULL DEFAULT 'PENDING',
  "sentAt" TIMESTAMPTZ(6),
  "acknowledgedAt" TIMESTAMPTZ(6),
  "evidenceJson" JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT "RecallCustomerNotice_recall_customer_key" UNIQUE ("recallId","customerId")
);
CREATE INDEX "RecallCustomerNotice_status_idx" ON "RecallCustomerNotice"("status");

CREATE TABLE "CapaRecord" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  "reference" TEXT NOT NULL UNIQUE,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "complaintId" UUID NOT NULL REFERENCES "CustomerComplaint"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "status" "CapaStatus" NOT NULL DEFAULT 'DRAFT',
  "ownerId" UUID NOT NULL,
  "rootCause" TEXT,
  "correctiveAction" TEXT,
  "preventiveAction" TEXT,
  "effectivenessEvidence" TEXT,
  "dueAt" TIMESTAMPTZ(6) NOT NULL,
  "closedAt" TIMESTAMPTZ(6)
);
CREATE INDEX "CapaRecord_status_dueAt_idx" ON "CapaRecord"("status","dueAt");
CREATE INDEX "CapaRecord_complaintId_idx" ON "CapaRecord"("complaintId");

CREATE FUNCTION protect_customer_care_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Customer care compliance history is immutable';
END;
$$;
CREATE TRIGGER complaint_investigation_immutable BEFORE UPDATE OR DELETE ON "ComplaintInvestigation"
  FOR EACH ROW EXECUTE FUNCTION protect_customer_care_history();
CREATE TRIGGER recall_scope_immutable BEFORE UPDATE OR DELETE ON "RecallAffectedShipment"
  FOR EACH ROW EXECUTE FUNCTION protect_customer_care_history();
