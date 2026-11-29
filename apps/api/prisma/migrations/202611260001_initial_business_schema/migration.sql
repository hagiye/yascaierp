BEGIN;
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('MARKETING', 'PRODUCTION', 'STORE', 'PROCUREMENT', 'FINANCE', 'QC_TECHNICIAN', 'QA_MANAGER', 'DISPATCH', 'GENERAL_MANAGER', 'ADMIN');

-- CreateEnum
CREATE TYPE "ProductCategory" AS ENUM ('LABELING_CASEIN', 'CORRUGATION_PASTING', 'SIZING', 'LAMINATION', 'WOOD', 'PET');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'RETIRED');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'CLARIFICATION_REQUIRED', 'ACCEPTED', 'IN_PRODUCTION', 'PARTIALLY_SHIPPED', 'SHIPPED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StockStatus" AS ENUM ('QUARANTINED', 'RELEASED', 'REJECTED', 'EXHAUSTED');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('ACTIVE', 'ISSUED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MovementKind" AS ENUM ('RECEIPT', 'ISSUE', 'ADJUSTMENT', 'REVERSAL', 'SHIPMENT');

-- CreateEnum
CREATE TYPE "BatchStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'ON_HOLD', 'AWAITING_QA', 'RELEASED', 'REJECTED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "StageStatus" AS ENUM ('WAITING', 'IN_PROGRESS', 'AWAITING_QC', 'PASSED', 'QC_FAILED', 'ON_HOLD', 'REWORK', 'AWAITING_RETEST');

-- CreateEnum
CREATE TYPE "CheckKind" AS ENUM ('QUANTITATIVE', 'QUALITATIVE');

-- CreateEnum
CREATE TYPE "InspectionScope" AS ENUM ('INCOMING', 'STAGE', 'FINAL');

-- CreateEnum
CREATE TYPE "QCOutcome" AS ENUM ('PENDING', 'PASS', 'FAIL');

-- CreateEnum
CREATE TYPE "DispositionKind" AS ENUM ('HOLD', 'REJECT', 'AUTHORIZE_REWORK', 'RESOLVE');

-- CreateEnum
CREATE TYPE "ReleaseDecision" AS ENUM ('APPROVE', 'REJECT', 'REQUEST_CORRECTION');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('REQUESTED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'REVERSED');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'DELIVERED', 'FAILED');

-- CreateEnum
CREATE TYPE "NotificationPriority" AS ENUM ('NORMAL', 'HIGH', 'CRITICAL');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "email" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "passwordHash" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "developmentOnly" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleAssignment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "role" "Role" NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "userId" UUID NOT NULL,
    "grantedById" UUID NOT NULL,

    CONSTRAINT "RoleAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Unit" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dimension" TEXT NOT NULL,

    CONSTRAINT "Unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnitConversion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "factor" DECIMAL(24,12) NOT NULL,
    "fromUnitId" UUID NOT NULL,
    "toUnitId" UUID NOT NULL,

    CONSTRAINT "UnitConversion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractReference" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "documentUrl" TEXT,
    "approvedAt" TIMESTAMPTZ(6),
    "customerId" UUID NOT NULL,
    "approvedById" UUID,

    CONSTRAINT "ContractReference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "ProductCategory" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "unitId" UUID NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RawMaterial" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "unitId" UUID NOT NULL,

    CONSTRAINT "RawMaterial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesOrder" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'DRAFT',
    "deliveryDueAt" TIMESTAMPTZ(6) NOT NULL,
    "requirements" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "customerId" UUID NOT NULL,
    "contractId" UUID NOT NULL,
    "createdById" UUID NOT NULL,

    CONSTRAINT "SalesOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lineNumber" INTEGER NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "unitPrice" DECIMAL(20,6),
    "currency" CHAR(3),
    "orderId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "unitId" UUID NOT NULL,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BomRevision" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'DRAFT',
    "demoOnly" BOOLEAN NOT NULL DEFAULT true,
    "baseQuantity" DECIMAL(20,6) NOT NULL,
    "yieldFactor" DECIMAL(18,9) NOT NULL,
    "approvedAt" TIMESTAMPTZ(6),
    "productId" UUID NOT NULL,
    "unitId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "qaApprovedById" UUID,
    "productionApprovedById" UUID,

    CONSTRAINT "BomRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BomLine" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lineNumber" INTEGER NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "bomId" UUID NOT NULL,
    "materialId" UUID NOT NULL,
    "unitId" UUID NOT NULL,

    CONSTRAINT "BomLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionTemplateVersion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'DRAFT',
    "demoOnly" BOOLEAN NOT NULL DEFAULT true,
    "approvedAt" TIMESTAMPTZ(6),
    "productId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "qaApprovedById" UUID,
    "productionApprovedById" UUID,

    CONSTRAINT "ProductionTemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StageDefinition" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sequence" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "mandatoryQC" BOOLEAN NOT NULL DEFAULT true,
    "requiredRole" "Role" NOT NULL DEFAULT 'PRODUCTION',
    "templateId" UUID NOT NULL,
    "qcSpecificationId" UUID,

    CONSTRAINT "StageDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QCSpecification" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL,
    "scope" "InspectionScope" NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'DRAFT',
    "demoOnly" BOOLEAN NOT NULL DEFAULT true,
    "approvedAt" TIMESTAMPTZ(6),
    "productId" UUID,
    "createdById" UUID NOT NULL,
    "qaApprovedById" UUID,
    "productionApprovedById" UUID,
    "materialId" UUID,

    CONSTRAINT "QCSpecification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QCCheckDefinition" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "code" TEXT NOT NULL,
    "methodReference" TEXT NOT NULL,
    "kind" "CheckKind" NOT NULL,
    "mandatory" BOOLEAN NOT NULL DEFAULT true,
    "lowerLimit" DECIMAL(20,6),
    "upperLimit" DECIMAL(20,6),
    "expectedValue" TEXT,
    "sampleRule" TEXT NOT NULL,
    "requiredRole" "Role" NOT NULL DEFAULT 'QC_TECHNICIAN',
    "specificationId" UUID NOT NULL,
    "unitId" UUID,

    CONSTRAINT "QCCheckDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialRequest" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'DRAFT',
    "orderId" UUID NOT NULL,
    "createdById" UUID NOT NULL,

    CONSTRAINT "MaterialRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialRequestLine" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lineNumber" INTEGER NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "needAt" TIMESTAMPTZ(6) NOT NULL,
    "requestId" UUID NOT NULL,
    "orderItemId" UUID NOT NULL,
    "bomId" UUID NOT NULL,
    "materialId" UUID NOT NULL,
    "unitId" UUID NOT NULL,

    CONSTRAINT "MaterialRequestLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseRequest" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" CHAR(3) NOT NULL,
    "purchaseReference" TEXT,
    "supplierLeadDays" INTEGER NOT NULL DEFAULT 0,
    "shippingDays" INTEGER NOT NULL DEFAULT 0,
    "customsDays" INTEGER NOT NULL DEFAULT 0,
    "inspectionDays" INTEGER NOT NULL DEFAULT 0,
    "supplierId" UUID NOT NULL,
    "createdById" UUID NOT NULL,

    CONSTRAINT "PurchaseRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseRequestLine" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lineNumber" INTEGER NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "estimatedUnitCost" DECIMAL(20,6) NOT NULL,
    "estimatedLandedCost" DECIMAL(20,6) NOT NULL,
    "needAt" TIMESTAMPTZ(6) NOT NULL,
    "requestId" UUID NOT NULL,
    "materialRequestLineId" UUID,
    "materialId" UUID NOT NULL,
    "unitId" UUID NOT NULL,

    CONSTRAINT "PurchaseRequestLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetApproval" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempt" INTEGER NOT NULL,
    "decision" "ApprovalStatus" NOT NULL,
    "amount" DECIMAL(20,6) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,

    CONSTRAINT "BudgetApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsReceipt" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "receivedAt" TIMESTAMPTZ(6) NOT NULL,
    "receivedById" UUID NOT NULL,

    CONSTRAINT "GoodsReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsReceiptLine" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lineNumber" INTEGER NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "receiptId" UUID NOT NULL,
    "purchaseLineId" UUID NOT NULL,
    "unitId" UUID NOT NULL,

    CONSTRAINT "GoodsReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RawMaterialLot" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "status" "StockStatus" NOT NULL DEFAULT 'QUARANTINED',
    "receivedQuantity" DECIMAL(20,6) NOT NULL,
    "onHandQuantity" DECIMAL(20,6) NOT NULL,
    "reservedQuantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "receiptLineId" UUID NOT NULL,
    "materialId" UUID NOT NULL,
    "unitId" UUID NOT NULL,

    CONSTRAINT "RawMaterialLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockReservation" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 0,
    "lotId" UUID NOT NULL,
    "requestLineId" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "createdById" UUID NOT NULL,

    CONSTRAINT "StockReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RawStockMovement" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "kind" "MovementKind" NOT NULL,
    "quantityDelta" DECIMAL(20,6) NOT NULL,
    "reason" TEXT NOT NULL,
    "lotId" UUID NOT NULL,
    "batchId" UUID,
    "reservationId" UUID,
    "actorId" UUID NOT NULL,
    "reversesId" UUID,

    CONSTRAINT "RawStockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionBatch" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "status" "BatchStatus" NOT NULL DEFAULT 'PLANNED',
    "plannedQuantity" DECIMAL(20,6) NOT NULL,
    "finishedQuantity" DECIMAL(20,6),
    "bomSnapshot" JSONB NOT NULL,
    "templateSnapshot" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "orderItemId" UUID NOT NULL,
    "bomId" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "unitId" UUID NOT NULL,
    "createdById" UUID NOT NULL,

    CONSTRAINT "ProductionBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BatchStage" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sequence" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "mandatoryQC" BOOLEAN NOT NULL,
    "requiredRole" "Role" NOT NULL,
    "status" "StageStatus" NOT NULL DEFAULT 'WAITING',
    "startedAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 0,
    "batchId" UUID NOT NULL,
    "sourceStageId" UUID NOT NULL,

    CONSTRAINT "BatchStage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FrozenQCCheck" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "scope" "InspectionScope" NOT NULL,
    "code" TEXT NOT NULL,
    "methodReference" TEXT NOT NULL,
    "kind" "CheckKind" NOT NULL,
    "mandatory" BOOLEAN NOT NULL,
    "lowerLimit" DECIMAL(20,6),
    "upperLimit" DECIMAL(20,6),
    "expectedValue" TEXT,
    "sampleRule" TEXT NOT NULL,
    "requiredRole" "Role" NOT NULL,
    "specificationVersion" INTEGER NOT NULL,
    "batchId" UUID,
    "stageId" UUID,
    "sourceCheckId" UUID NOT NULL,
    "unitId" UUID,
    "rawLotId" UUID,

    CONSTRAINT "FrozenQCCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QCAttempt" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "scope" "InspectionScope" NOT NULL,
    "sampleIdentity" TEXT NOT NULL,
    "instrumentReference" TEXT NOT NULL,
    "observedAt" TIMESTAMPTZ(6) NOT NULL,
    "notes" TEXT,
    "batchId" UUID,
    "stageId" UUID,
    "rawLotId" UUID,
    "recordedById" UUID NOT NULL,
    "reworkId" UUID,

    CONSTRAINT "QCAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QCResult" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "outcome" "QCOutcome" NOT NULL,
    "numericValue" DECIMAL(20,6),
    "qualitativeValue" TEXT,
    "evidence" JSONB NOT NULL,
    "attemptId" UUID NOT NULL,
    "checkId" UUID NOT NULL,

    CONSTRAINT "QCResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QCReview" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "outcome" "QCOutcome" NOT NULL,
    "reason" TEXT NOT NULL,
    "attemptId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,

    CONSTRAINT "QCReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Nonconformity" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "blocking" BOOLEAN NOT NULL DEFAULT true,
    "attemptId" UUID NOT NULL,
    "raisedById" UUID NOT NULL,

    CONSTRAINT "Nonconformity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Disposition" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" "DispositionKind" NOT NULL,
    "reason" TEXT NOT NULL,
    "instructions" TEXT,
    "nonconformityId" UUID NOT NULL,
    "authorizedById" UUID NOT NULL,

    CONSTRAINT "Disposition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReworkAuthorization" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "retestInstructions" TEXT NOT NULL,
    "dispositionId" UUID NOT NULL,
    "batchId" UUID NOT NULL,

    CONSTRAINT "ReworkAuthorization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QARelease" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "decision" "ReleaseDecision" NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "batchId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "specificationId" UUID NOT NULL,

    CONSTRAINT "QARelease_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinishedGoodsLot" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "onHandQuantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "reservedQuantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "batchId" UUID NOT NULL,
    "releaseId" UUID NOT NULL,
    "unitId" UUID NOT NULL,

    CONSTRAINT "FinishedGoodsLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreDeliveryTransfer" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'REQUESTED',
    "idempotencyKey" TEXT NOT NULL,
    "lotId" UUID NOT NULL,
    "requestedById" UUID NOT NULL,

    CONSTRAINT "PreDeliveryTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreDeliveryReceipt" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "location" TEXT NOT NULL,
    "discrepancyReason" TEXT,
    "receivedAt" TIMESTAMPTZ(6) NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "transferId" UUID NOT NULL,
    "receivedById" UUID NOT NULL,

    CONSTRAINT "PreDeliveryReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Shipment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'DRAFT',
    "destination" TEXT NOT NULL,
    "transporterReference" TEXT NOT NULL,
    "plannedAt" TIMESTAMPTZ(6) NOT NULL,
    "shippedAt" TIMESTAMPTZ(6),
    "idempotencyKey" TEXT NOT NULL,
    "orderId" UUID NOT NULL,
    "createdById" UUID NOT NULL,

    CONSTRAINT "Shipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShipmentItem" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lineNumber" INTEGER NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "shipmentId" UUID NOT NULL,
    "orderItemId" UUID NOT NULL,
    "receiptId" UUID NOT NULL,
    "unitId" UUID NOT NULL,

    CONSTRAINT "ShipmentItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinishedStockMovement" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "kind" "MovementKind" NOT NULL,
    "quantityDelta" DECIMAL(20,6) NOT NULL,
    "reason" TEXT NOT NULL,
    "lotId" UUID NOT NULL,
    "receiptId" UUID,
    "shipmentItemId" UUID,
    "actorId" UUID NOT NULL,
    "reversesId" UUID,

    CONSTRAINT "FinishedStockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventType" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "deduplicationKey" TEXT NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMPTZ(6),
    "deliveredAt" TIMESTAMPTZ(6),
    "lastError" TEXT,
    "actorId" UUID,

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "priority" "NotificationPriority" NOT NULL DEFAULT 'NORMAL',
    "deduplicationKey" TEXT NOT NULL,
    "readAt" TIMESTAMPTZ(6),
    "acknowledgedAt" TIMESTAMPTZ(6),
    "eventId" UUID NOT NULL,
    "recipientId" UUID NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEntry" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" UUID NOT NULL,
    "priorState" JSONB,
    "currentState" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "actorId" UUID NOT NULL,

    CONSTRAINT "AuditEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "RoleAssignment_userId_idx" ON "RoleAssignment"("userId");

-- CreateIndex
CREATE INDEX "RoleAssignment_grantedById_idx" ON "RoleAssignment"("grantedById");

-- CreateIndex
CREATE UNIQUE INDEX "RoleAssignment_userId_role_key" ON "RoleAssignment"("userId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_code_key" ON "Unit"("code");

-- CreateIndex
CREATE INDEX "UnitConversion_fromUnitId_idx" ON "UnitConversion"("fromUnitId");

-- CreateIndex
CREATE INDEX "UnitConversion_toUnitId_idx" ON "UnitConversion"("toUnitId");

-- CreateIndex
CREATE UNIQUE INDEX "UnitConversion_fromUnitId_toUnitId_key" ON "UnitConversion"("fromUnitId", "toUnitId");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_code_key" ON "Customer"("code");

-- CreateIndex
CREATE INDEX "ContractReference_customerId_idx" ON "ContractReference"("customerId");

-- CreateIndex
CREATE INDEX "ContractReference_approvedById_idx" ON "ContractReference"("approvedById");

-- CreateIndex
CREATE UNIQUE INDEX "ContractReference_customerId_reference_key" ON "ContractReference"("customerId", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "Product_code_key" ON "Product"("code");

-- CreateIndex
CREATE INDEX "Product_unitId_idx" ON "Product"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "RawMaterial_code_key" ON "RawMaterial"("code");

-- CreateIndex
CREATE INDEX "RawMaterial_unitId_idx" ON "RawMaterial"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_code_key" ON "Supplier"("code");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrder_reference_key" ON "SalesOrder"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrder_idempotencyKey_key" ON "SalesOrder"("idempotencyKey");

-- CreateIndex
CREATE INDEX "SalesOrder_status_deliveryDueAt_idx" ON "SalesOrder"("status", "deliveryDueAt");

-- CreateIndex
CREATE INDEX "SalesOrder_customerId_idx" ON "SalesOrder"("customerId");

-- CreateIndex
CREATE INDEX "SalesOrder_contractId_idx" ON "SalesOrder"("contractId");

-- CreateIndex
CREATE INDEX "SalesOrder_createdById_idx" ON "SalesOrder"("createdById");

-- CreateIndex
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");

-- CreateIndex
CREATE INDEX "OrderItem_productId_idx" ON "OrderItem"("productId");

-- CreateIndex
CREATE INDEX "OrderItem_unitId_idx" ON "OrderItem"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderItem_orderId_lineNumber_key" ON "OrderItem"("orderId", "lineNumber");

-- CreateIndex
CREATE INDEX "BomRevision_productId_idx" ON "BomRevision"("productId");

-- CreateIndex
CREATE INDEX "BomRevision_unitId_idx" ON "BomRevision"("unitId");

-- CreateIndex
CREATE INDEX "BomRevision_createdById_idx" ON "BomRevision"("createdById");

-- CreateIndex
CREATE INDEX "BomRevision_qaApprovedById_idx" ON "BomRevision"("qaApprovedById");

-- CreateIndex
CREATE INDEX "BomRevision_productionApprovedById_idx" ON "BomRevision"("productionApprovedById");

-- CreateIndex
CREATE UNIQUE INDEX "BomRevision_productId_revision_key" ON "BomRevision"("productId", "revision");

-- CreateIndex
CREATE INDEX "BomLine_bomId_idx" ON "BomLine"("bomId");

-- CreateIndex
CREATE INDEX "BomLine_materialId_idx" ON "BomLine"("materialId");

-- CreateIndex
CREATE INDEX "BomLine_unitId_idx" ON "BomLine"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "BomLine_bomId_lineNumber_key" ON "BomLine"("bomId", "lineNumber");

-- CreateIndex
CREATE INDEX "ProductionTemplateVersion_productId_idx" ON "ProductionTemplateVersion"("productId");

-- CreateIndex
CREATE INDEX "ProductionTemplateVersion_createdById_idx" ON "ProductionTemplateVersion"("createdById");

-- CreateIndex
CREATE INDEX "ProductionTemplateVersion_qaApprovedById_idx" ON "ProductionTemplateVersion"("qaApprovedById");

-- CreateIndex
CREATE INDEX "ProductionTemplateVersion_productionApprovedById_idx" ON "ProductionTemplateVersion"("productionApprovedById");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionTemplateVersion_productId_version_key" ON "ProductionTemplateVersion"("productId", "version");

-- CreateIndex
CREATE INDEX "StageDefinition_templateId_idx" ON "StageDefinition"("templateId");

-- CreateIndex
CREATE INDEX "StageDefinition_qcSpecificationId_idx" ON "StageDefinition"("qcSpecificationId");

-- CreateIndex
CREATE UNIQUE INDEX "StageDefinition_templateId_sequence_key" ON "StageDefinition"("templateId", "sequence");

-- CreateIndex
CREATE INDEX "QCSpecification_materialId_idx" ON "QCSpecification"("materialId");

-- CreateIndex
CREATE INDEX "QCSpecification_productId_idx" ON "QCSpecification"("productId");

-- CreateIndex
CREATE INDEX "QCSpecification_createdById_idx" ON "QCSpecification"("createdById");

-- CreateIndex
CREATE INDEX "QCSpecification_qaApprovedById_idx" ON "QCSpecification"("qaApprovedById");

-- CreateIndex
CREATE INDEX "QCSpecification_productionApprovedById_idx" ON "QCSpecification"("productionApprovedById");

-- CreateIndex
CREATE UNIQUE INDEX "QCSpecification_materialId_scope_version_key" ON "QCSpecification"("materialId", "scope", "version");

-- CreateIndex
CREATE UNIQUE INDEX "QCSpecification_productId_scope_version_key" ON "QCSpecification"("productId", "scope", "version");

-- CreateIndex
CREATE INDEX "QCCheckDefinition_specificationId_idx" ON "QCCheckDefinition"("specificationId");

-- CreateIndex
CREATE INDEX "QCCheckDefinition_unitId_idx" ON "QCCheckDefinition"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "QCCheckDefinition_specificationId_code_key" ON "QCCheckDefinition"("specificationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "MaterialRequest_reference_key" ON "MaterialRequest"("reference");

-- CreateIndex
CREATE INDEX "MaterialRequest_orderId_idx" ON "MaterialRequest"("orderId");

-- CreateIndex
CREATE INDEX "MaterialRequest_createdById_idx" ON "MaterialRequest"("createdById");

-- CreateIndex
CREATE INDEX "MaterialRequestLine_requestId_idx" ON "MaterialRequestLine"("requestId");

-- CreateIndex
CREATE INDEX "MaterialRequestLine_orderItemId_idx" ON "MaterialRequestLine"("orderItemId");

-- CreateIndex
CREATE INDEX "MaterialRequestLine_bomId_idx" ON "MaterialRequestLine"("bomId");

-- CreateIndex
CREATE INDEX "MaterialRequestLine_materialId_idx" ON "MaterialRequestLine"("materialId");

-- CreateIndex
CREATE INDEX "MaterialRequestLine_unitId_idx" ON "MaterialRequestLine"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "MaterialRequestLine_requestId_lineNumber_key" ON "MaterialRequestLine"("requestId", "lineNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseRequest_reference_key" ON "PurchaseRequest"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseRequest_idempotencyKey_key" ON "PurchaseRequest"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseRequest_purchaseReference_key" ON "PurchaseRequest"("purchaseReference");

-- CreateIndex
CREATE INDEX "PurchaseRequest_supplierId_idx" ON "PurchaseRequest"("supplierId");

-- CreateIndex
CREATE INDEX "PurchaseRequest_createdById_idx" ON "PurchaseRequest"("createdById");

-- CreateIndex
CREATE INDEX "PurchaseRequestLine_requestId_idx" ON "PurchaseRequestLine"("requestId");

-- CreateIndex
CREATE INDEX "PurchaseRequestLine_materialRequestLineId_idx" ON "PurchaseRequestLine"("materialRequestLineId");

-- CreateIndex
CREATE INDEX "PurchaseRequestLine_materialId_idx" ON "PurchaseRequestLine"("materialId");

-- CreateIndex
CREATE INDEX "PurchaseRequestLine_unitId_idx" ON "PurchaseRequestLine"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseRequestLine_requestId_lineNumber_key" ON "PurchaseRequestLine"("requestId", "lineNumber");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetApproval_idempotencyKey_key" ON "BudgetApproval"("idempotencyKey");

-- CreateIndex
CREATE INDEX "BudgetApproval_requestId_idx" ON "BudgetApproval"("requestId");

-- CreateIndex
CREATE INDEX "BudgetApproval_reviewerId_idx" ON "BudgetApproval"("reviewerId");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetApproval_requestId_attempt_key" ON "BudgetApproval"("requestId", "attempt");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_reference_key" ON "GoodsReceipt"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_idempotencyKey_key" ON "GoodsReceipt"("idempotencyKey");

-- CreateIndex
CREATE INDEX "GoodsReceipt_receivedById_idx" ON "GoodsReceipt"("receivedById");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_receiptId_idx" ON "GoodsReceiptLine"("receiptId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_purchaseLineId_idx" ON "GoodsReceiptLine"("purchaseLineId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_unitId_idx" ON "GoodsReceiptLine"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceiptLine_receiptId_lineNumber_key" ON "GoodsReceiptLine"("receiptId", "lineNumber");

-- CreateIndex
CREATE UNIQUE INDEX "RawMaterialLot_reference_key" ON "RawMaterialLot"("reference");

-- CreateIndex
CREATE INDEX "RawMaterialLot_materialId_status_idx" ON "RawMaterialLot"("materialId", "status");

-- CreateIndex
CREATE INDEX "RawMaterialLot_receiptLineId_idx" ON "RawMaterialLot"("receiptLineId");

-- CreateIndex
CREATE INDEX "RawMaterialLot_materialId_idx" ON "RawMaterialLot"("materialId");

-- CreateIndex
CREATE INDEX "RawMaterialLot_unitId_idx" ON "RawMaterialLot"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "StockReservation_reference_key" ON "StockReservation"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "StockReservation_idempotencyKey_key" ON "StockReservation"("idempotencyKey");

-- CreateIndex
CREATE INDEX "StockReservation_lotId_idx" ON "StockReservation"("lotId");

-- CreateIndex
CREATE INDEX "StockReservation_requestLineId_idx" ON "StockReservation"("requestLineId");

-- CreateIndex
CREATE INDEX "StockReservation_batchId_idx" ON "StockReservation"("batchId");

-- CreateIndex
CREATE INDEX "StockReservation_createdById_idx" ON "StockReservation"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "RawStockMovement_reference_key" ON "RawStockMovement"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "RawStockMovement_idempotencyKey_key" ON "RawStockMovement"("idempotencyKey");

-- CreateIndex
CREATE INDEX "RawStockMovement_lotId_idx" ON "RawStockMovement"("lotId");

-- CreateIndex
CREATE INDEX "RawStockMovement_batchId_idx" ON "RawStockMovement"("batchId");

-- CreateIndex
CREATE INDEX "RawStockMovement_reservationId_idx" ON "RawStockMovement"("reservationId");

-- CreateIndex
CREATE INDEX "RawStockMovement_actorId_idx" ON "RawStockMovement"("actorId");

-- CreateIndex
CREATE INDEX "RawStockMovement_reversesId_idx" ON "RawStockMovement"("reversesId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionBatch_reference_key" ON "ProductionBatch"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionBatch_idempotencyKey_key" ON "ProductionBatch"("idempotencyKey");

-- CreateIndex
CREATE INDEX "ProductionBatch_status_createdAt_idx" ON "ProductionBatch"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ProductionBatch_orderItemId_idx" ON "ProductionBatch"("orderItemId");

-- CreateIndex
CREATE INDEX "ProductionBatch_bomId_idx" ON "ProductionBatch"("bomId");

-- CreateIndex
CREATE INDEX "ProductionBatch_templateId_idx" ON "ProductionBatch"("templateId");

-- CreateIndex
CREATE INDEX "ProductionBatch_unitId_idx" ON "ProductionBatch"("unitId");

-- CreateIndex
CREATE INDEX "ProductionBatch_createdById_idx" ON "ProductionBatch"("createdById");

-- CreateIndex
CREATE INDEX "BatchStage_batchId_idx" ON "BatchStage"("batchId");

-- CreateIndex
CREATE INDEX "BatchStage_sourceStageId_idx" ON "BatchStage"("sourceStageId");

-- CreateIndex
CREATE UNIQUE INDEX "BatchStage_batchId_sequence_key" ON "BatchStage"("batchId", "sequence");

-- CreateIndex
CREATE INDEX "FrozenQCCheck_rawLotId_idx" ON "FrozenQCCheck"("rawLotId");

-- CreateIndex
CREATE INDEX "FrozenQCCheck_batchId_idx" ON "FrozenQCCheck"("batchId");

-- CreateIndex
CREATE INDEX "FrozenQCCheck_stageId_idx" ON "FrozenQCCheck"("stageId");

-- CreateIndex
CREATE INDEX "FrozenQCCheck_sourceCheckId_idx" ON "FrozenQCCheck"("sourceCheckId");

-- CreateIndex
CREATE INDEX "FrozenQCCheck_unitId_idx" ON "FrozenQCCheck"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "FrozenQCCheck_batchId_sourceCheckId_stageId_key" ON "FrozenQCCheck"("batchId", "sourceCheckId", "stageId");

-- CreateIndex
CREATE UNIQUE INDEX "QCAttempt_reference_key" ON "QCAttempt"("reference");

-- CreateIndex
CREATE INDEX "QCAttempt_batchId_scope_attemptNumber_idx" ON "QCAttempt"("batchId", "scope", "attemptNumber");

-- CreateIndex
CREATE INDEX "QCAttempt_batchId_idx" ON "QCAttempt"("batchId");

-- CreateIndex
CREATE INDEX "QCAttempt_stageId_idx" ON "QCAttempt"("stageId");

-- CreateIndex
CREATE INDEX "QCAttempt_rawLotId_idx" ON "QCAttempt"("rawLotId");

-- CreateIndex
CREATE INDEX "QCAttempt_recordedById_idx" ON "QCAttempt"("recordedById");

-- CreateIndex
CREATE INDEX "QCAttempt_reworkId_idx" ON "QCAttempt"("reworkId");

-- CreateIndex
CREATE UNIQUE INDEX "QCAttempt_stageId_attemptNumber_key" ON "QCAttempt"("stageId", "attemptNumber");

-- CreateIndex
CREATE INDEX "QCResult_attemptId_idx" ON "QCResult"("attemptId");

-- CreateIndex
CREATE INDEX "QCResult_checkId_idx" ON "QCResult"("checkId");

-- CreateIndex
CREATE UNIQUE INDEX "QCResult_attemptId_checkId_key" ON "QCResult"("attemptId", "checkId");

-- CreateIndex
CREATE INDEX "QCReview_attemptId_idx" ON "QCReview"("attemptId");

-- CreateIndex
CREATE INDEX "QCReview_reviewerId_idx" ON "QCReview"("reviewerId");

-- CreateIndex
CREATE UNIQUE INDEX "QCReview_attemptId_key" ON "QCReview"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "Nonconformity_reference_key" ON "Nonconformity"("reference");

-- CreateIndex
CREATE INDEX "Nonconformity_attemptId_idx" ON "Nonconformity"("attemptId");

-- CreateIndex
CREATE INDEX "Nonconformity_raisedById_idx" ON "Nonconformity"("raisedById");

-- CreateIndex
CREATE INDEX "Disposition_nonconformityId_createdAt_idx" ON "Disposition"("nonconformityId", "createdAt");

-- CreateIndex
CREATE INDEX "Disposition_nonconformityId_idx" ON "Disposition"("nonconformityId");

-- CreateIndex
CREATE INDEX "Disposition_authorizedById_idx" ON "Disposition"("authorizedById");

-- CreateIndex
CREATE UNIQUE INDEX "ReworkAuthorization_reference_key" ON "ReworkAuthorization"("reference");

-- CreateIndex
CREATE INDEX "ReworkAuthorization_dispositionId_idx" ON "ReworkAuthorization"("dispositionId");

-- CreateIndex
CREATE INDEX "ReworkAuthorization_batchId_idx" ON "ReworkAuthorization"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "one_rework_per_disposition" ON "ReworkAuthorization"("dispositionId");

-- CreateIndex
CREATE UNIQUE INDEX "QARelease_reference_key" ON "QARelease"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "QARelease_idempotencyKey_key" ON "QARelease"("idempotencyKey");

-- CreateIndex
CREATE INDEX "QARelease_batchId_createdAt_idx" ON "QARelease"("batchId", "createdAt");

-- CreateIndex
CREATE INDEX "QARelease_batchId_idx" ON "QARelease"("batchId");

-- CreateIndex
CREATE INDEX "QARelease_reviewerId_idx" ON "QARelease"("reviewerId");

-- CreateIndex
CREATE INDEX "QARelease_specificationId_idx" ON "QARelease"("specificationId");

-- CreateIndex
CREATE UNIQUE INDEX "FinishedGoodsLot_reference_key" ON "FinishedGoodsLot"("reference");

-- CreateIndex
CREATE INDEX "FinishedGoodsLot_batchId_idx" ON "FinishedGoodsLot"("batchId");

-- CreateIndex
CREATE INDEX "FinishedGoodsLot_releaseId_idx" ON "FinishedGoodsLot"("releaseId");

-- CreateIndex
CREATE INDEX "FinishedGoodsLot_unitId_idx" ON "FinishedGoodsLot"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "PreDeliveryTransfer_reference_key" ON "PreDeliveryTransfer"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "PreDeliveryTransfer_idempotencyKey_key" ON "PreDeliveryTransfer"("idempotencyKey");

-- CreateIndex
CREATE INDEX "PreDeliveryTransfer_lotId_idx" ON "PreDeliveryTransfer"("lotId");

-- CreateIndex
CREATE INDEX "PreDeliveryTransfer_requestedById_idx" ON "PreDeliveryTransfer"("requestedById");

-- CreateIndex
CREATE UNIQUE INDEX "PreDeliveryReceipt_reference_key" ON "PreDeliveryReceipt"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "PreDeliveryReceipt_idempotencyKey_key" ON "PreDeliveryReceipt"("idempotencyKey");

-- CreateIndex
CREATE INDEX "PreDeliveryReceipt_transferId_idx" ON "PreDeliveryReceipt"("transferId");

-- CreateIndex
CREATE INDEX "PreDeliveryReceipt_receivedById_idx" ON "PreDeliveryReceipt"("receivedById");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_reference_key" ON "Shipment"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_idempotencyKey_key" ON "Shipment"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Shipment_orderId_idx" ON "Shipment"("orderId");

-- CreateIndex
CREATE INDEX "Shipment_createdById_idx" ON "Shipment"("createdById");

-- CreateIndex
CREATE INDEX "ShipmentItem_shipmentId_idx" ON "ShipmentItem"("shipmentId");

-- CreateIndex
CREATE INDEX "ShipmentItem_orderItemId_idx" ON "ShipmentItem"("orderItemId");

-- CreateIndex
CREATE INDEX "ShipmentItem_receiptId_idx" ON "ShipmentItem"("receiptId");

-- CreateIndex
CREATE INDEX "ShipmentItem_unitId_idx" ON "ShipmentItem"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "ShipmentItem_shipmentId_lineNumber_key" ON "ShipmentItem"("shipmentId", "lineNumber");

-- CreateIndex
CREATE UNIQUE INDEX "FinishedStockMovement_reference_key" ON "FinishedStockMovement"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "FinishedStockMovement_idempotencyKey_key" ON "FinishedStockMovement"("idempotencyKey");

-- CreateIndex
CREATE INDEX "FinishedStockMovement_lotId_idx" ON "FinishedStockMovement"("lotId");

-- CreateIndex
CREATE INDEX "FinishedStockMovement_receiptId_idx" ON "FinishedStockMovement"("receiptId");

-- CreateIndex
CREATE INDEX "FinishedStockMovement_shipmentItemId_idx" ON "FinishedStockMovement"("shipmentItemId");

-- CreateIndex
CREATE INDEX "FinishedStockMovement_actorId_idx" ON "FinishedStockMovement"("actorId");

-- CreateIndex
CREATE INDEX "FinishedStockMovement_reversesId_idx" ON "FinishedStockMovement"("reversesId");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEvent_deduplicationKey_key" ON "OutboxEvent"("deduplicationKey");

-- CreateIndex
CREATE INDEX "OutboxEvent_status_availableAt_idx" ON "OutboxEvent"("status", "availableAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_entityType_entityId_idx" ON "OutboxEvent"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "OutboxEvent_actorId_idx" ON "OutboxEvent"("actorId");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_deduplicationKey_key" ON "Notification"("deduplicationKey");

-- CreateIndex
CREATE INDEX "Notification_recipientId_readAt_createdAt_idx" ON "Notification"("recipientId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_eventId_idx" ON "Notification"("eventId");

-- CreateIndex
CREATE INDEX "Notification_recipientId_idx" ON "Notification"("recipientId");

-- CreateIndex
CREATE INDEX "AuditEntry_entityType_entityId_createdAt_idx" ON "AuditEntry"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEntry_actorId_idx" ON "AuditEntry"("actorId");

-- AddForeignKey
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "UnitConversion" ADD CONSTRAINT "UnitConversion_fromUnitId_fkey" FOREIGN KEY ("fromUnitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "UnitConversion" ADD CONSTRAINT "UnitConversion_toUnitId_fkey" FOREIGN KEY ("toUnitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContractReference" ADD CONSTRAINT "ContractReference_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContractReference" ADD CONSTRAINT "ContractReference_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RawMaterial" ADD CONSTRAINT "RawMaterial_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "ContractReference"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesOrder"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BomRevision" ADD CONSTRAINT "BomRevision_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BomRevision" ADD CONSTRAINT "BomRevision_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BomRevision" ADD CONSTRAINT "BomRevision_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BomRevision" ADD CONSTRAINT "BomRevision_qaApprovedById_fkey" FOREIGN KEY ("qaApprovedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BomRevision" ADD CONSTRAINT "BomRevision_productionApprovedById_fkey" FOREIGN KEY ("productionApprovedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BomLine" ADD CONSTRAINT "BomLine_bomId_fkey" FOREIGN KEY ("bomId") REFERENCES "BomRevision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BomLine" ADD CONSTRAINT "BomLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "RawMaterial"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BomLine" ADD CONSTRAINT "BomLine_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductionTemplateVersion" ADD CONSTRAINT "ProductionTemplateVersion_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductionTemplateVersion" ADD CONSTRAINT "ProductionTemplateVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductionTemplateVersion" ADD CONSTRAINT "ProductionTemplateVersion_qaApprovedById_fkey" FOREIGN KEY ("qaApprovedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductionTemplateVersion" ADD CONSTRAINT "ProductionTemplateVersion_productionApprovedById_fkey" FOREIGN KEY ("productionApprovedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StageDefinition" ADD CONSTRAINT "StageDefinition_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ProductionTemplateVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StageDefinition" ADD CONSTRAINT "StageDefinition_qcSpecificationId_fkey" FOREIGN KEY ("qcSpecificationId") REFERENCES "QCSpecification"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCSpecification" ADD CONSTRAINT "QCSpecification_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCSpecification" ADD CONSTRAINT "QCSpecification_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCSpecification" ADD CONSTRAINT "QCSpecification_qaApprovedById_fkey" FOREIGN KEY ("qaApprovedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCSpecification" ADD CONSTRAINT "QCSpecification_productionApprovedById_fkey" FOREIGN KEY ("productionApprovedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCSpecification" ADD CONSTRAINT "QCSpecification_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "RawMaterial"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCCheckDefinition" ADD CONSTRAINT "QCCheckDefinition_specificationId_fkey" FOREIGN KEY ("specificationId") REFERENCES "QCSpecification"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCCheckDefinition" ADD CONSTRAINT "QCCheckDefinition_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MaterialRequest" ADD CONSTRAINT "MaterialRequest_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesOrder"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MaterialRequest" ADD CONSTRAINT "MaterialRequest_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MaterialRequestLine" ADD CONSTRAINT "MaterialRequestLine_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "MaterialRequest"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MaterialRequestLine" ADD CONSTRAINT "MaterialRequestLine_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MaterialRequestLine" ADD CONSTRAINT "MaterialRequestLine_bomId_fkey" FOREIGN KEY ("bomId") REFERENCES "BomRevision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MaterialRequestLine" ADD CONSTRAINT "MaterialRequestLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "RawMaterial"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MaterialRequestLine" ADD CONSTRAINT "MaterialRequestLine_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PurchaseRequestLine" ADD CONSTRAINT "PurchaseRequestLine_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "PurchaseRequest"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PurchaseRequestLine" ADD CONSTRAINT "PurchaseRequestLine_materialRequestLineId_fkey" FOREIGN KEY ("materialRequestLineId") REFERENCES "MaterialRequestLine"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PurchaseRequestLine" ADD CONSTRAINT "PurchaseRequestLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "RawMaterial"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PurchaseRequestLine" ADD CONSTRAINT "PurchaseRequestLine_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BudgetApproval" ADD CONSTRAINT "BudgetApproval_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "PurchaseRequest"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BudgetApproval" ADD CONSTRAINT "BudgetApproval_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "GoodsReceipt"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_purchaseLineId_fkey" FOREIGN KEY ("purchaseLineId") REFERENCES "PurchaseRequestLine"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RawMaterialLot" ADD CONSTRAINT "RawMaterialLot_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "GoodsReceiptLine"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RawMaterialLot" ADD CONSTRAINT "RawMaterialLot_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "RawMaterial"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RawMaterialLot" ADD CONSTRAINT "RawMaterialLot_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "RawMaterialLot"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_requestLineId_fkey" FOREIGN KEY ("requestLineId") REFERENCES "MaterialRequestLine"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ProductionBatch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RawStockMovement" ADD CONSTRAINT "RawStockMovement_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "RawMaterialLot"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RawStockMovement" ADD CONSTRAINT "RawStockMovement_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ProductionBatch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RawStockMovement" ADD CONSTRAINT "RawStockMovement_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "StockReservation"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RawStockMovement" ADD CONSTRAINT "RawStockMovement_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RawStockMovement" ADD CONSTRAINT "RawStockMovement_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "RawStockMovement"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductionBatch" ADD CONSTRAINT "ProductionBatch_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductionBatch" ADD CONSTRAINT "ProductionBatch_bomId_fkey" FOREIGN KEY ("bomId") REFERENCES "BomRevision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductionBatch" ADD CONSTRAINT "ProductionBatch_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ProductionTemplateVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductionBatch" ADD CONSTRAINT "ProductionBatch_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductionBatch" ADD CONSTRAINT "ProductionBatch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BatchStage" ADD CONSTRAINT "BatchStage_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ProductionBatch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BatchStage" ADD CONSTRAINT "BatchStage_sourceStageId_fkey" FOREIGN KEY ("sourceStageId") REFERENCES "StageDefinition"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FrozenQCCheck" ADD CONSTRAINT "FrozenQCCheck_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ProductionBatch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FrozenQCCheck" ADD CONSTRAINT "FrozenQCCheck_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "BatchStage"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FrozenQCCheck" ADD CONSTRAINT "FrozenQCCheck_sourceCheckId_fkey" FOREIGN KEY ("sourceCheckId") REFERENCES "QCCheckDefinition"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FrozenQCCheck" ADD CONSTRAINT "FrozenQCCheck_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FrozenQCCheck" ADD CONSTRAINT "FrozenQCCheck_rawLotId_fkey" FOREIGN KEY ("rawLotId") REFERENCES "RawMaterialLot"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCAttempt" ADD CONSTRAINT "QCAttempt_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ProductionBatch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCAttempt" ADD CONSTRAINT "QCAttempt_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "BatchStage"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCAttempt" ADD CONSTRAINT "QCAttempt_rawLotId_fkey" FOREIGN KEY ("rawLotId") REFERENCES "RawMaterialLot"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCAttempt" ADD CONSTRAINT "QCAttempt_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCAttempt" ADD CONSTRAINT "QCAttempt_reworkId_fkey" FOREIGN KEY ("reworkId") REFERENCES "ReworkAuthorization"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCResult" ADD CONSTRAINT "QCResult_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "QCAttempt"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCResult" ADD CONSTRAINT "QCResult_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "FrozenQCCheck"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCReview" ADD CONSTRAINT "QCReview_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "QCAttempt"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QCReview" ADD CONSTRAINT "QCReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Nonconformity" ADD CONSTRAINT "Nonconformity_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "QCAttempt"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Nonconformity" ADD CONSTRAINT "Nonconformity_raisedById_fkey" FOREIGN KEY ("raisedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Disposition" ADD CONSTRAINT "Disposition_nonconformityId_fkey" FOREIGN KEY ("nonconformityId") REFERENCES "Nonconformity"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Disposition" ADD CONSTRAINT "Disposition_authorizedById_fkey" FOREIGN KEY ("authorizedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReworkAuthorization" ADD CONSTRAINT "ReworkAuthorization_dispositionId_fkey" FOREIGN KEY ("dispositionId") REFERENCES "Disposition"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReworkAuthorization" ADD CONSTRAINT "ReworkAuthorization_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ProductionBatch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QARelease" ADD CONSTRAINT "QARelease_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ProductionBatch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QARelease" ADD CONSTRAINT "QARelease_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QARelease" ADD CONSTRAINT "QARelease_specificationId_fkey" FOREIGN KEY ("specificationId") REFERENCES "QCSpecification"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FinishedGoodsLot" ADD CONSTRAINT "FinishedGoodsLot_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ProductionBatch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FinishedGoodsLot" ADD CONSTRAINT "FinishedGoodsLot_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "QARelease"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FinishedGoodsLot" ADD CONSTRAINT "FinishedGoodsLot_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PreDeliveryTransfer" ADD CONSTRAINT "PreDeliveryTransfer_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "FinishedGoodsLot"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PreDeliveryTransfer" ADD CONSTRAINT "PreDeliveryTransfer_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PreDeliveryReceipt" ADD CONSTRAINT "PreDeliveryReceipt_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "PreDeliveryTransfer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PreDeliveryReceipt" ADD CONSTRAINT "PreDeliveryReceipt_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesOrder"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ShipmentItem" ADD CONSTRAINT "ShipmentItem_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ShipmentItem" ADD CONSTRAINT "ShipmentItem_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ShipmentItem" ADD CONSTRAINT "ShipmentItem_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "PreDeliveryReceipt"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ShipmentItem" ADD CONSTRAINT "ShipmentItem_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FinishedStockMovement" ADD CONSTRAINT "FinishedStockMovement_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "FinishedGoodsLot"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FinishedStockMovement" ADD CONSTRAINT "FinishedStockMovement_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "PreDeliveryReceipt"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FinishedStockMovement" ADD CONSTRAINT "FinishedStockMovement_shipmentItemId_fkey" FOREIGN KEY ("shipmentItemId") REFERENCES "ShipmentItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FinishedStockMovement" ADD CONSTRAINT "FinishedStockMovement_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FinishedStockMovement" ADD CONSTRAINT "FinishedStockMovement_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "FinishedStockMovement"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OutboxEvent" ADD CONSTRAINT "OutboxEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OutboxEvent"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AuditEntry" ADD CONSTRAINT "AuditEntry_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

COMMIT;
