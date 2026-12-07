CREATE TYPE "EquipmentStatus" AS ENUM ('ACTIVE','UNDER_MAINTENANCE','OUT_OF_SERVICE','RETIRED');
CREATE TYPE "EquipmentCriticality" AS ENUM ('LOW','MEDIUM','HIGH','CRITICAL');
CREATE TYPE "MaintenanceType" AS ENUM ('PREVENTIVE','BREAKDOWN','CORRECTIVE','CALIBRATION');
CREATE TYPE "MaintenancePriority" AS ENUM ('LOW','MEDIUM','HIGH','CRITICAL');
CREATE TYPE "MaintenanceWorkOrderStatus" AS ENUM ('DRAFT','SCHEDULED','IN_PROGRESS','ON_HOLD','COMPLETED','CANCELLED');

CREATE TABLE "MaintenanceEquipment" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(6) NOT NULL,
 "code" TEXT NOT NULL,
 "name" TEXT NOT NULL,
 "serialNumber" TEXT,
 "location" TEXT NOT NULL,
 "status" "EquipmentStatus" NOT NULL DEFAULT 'ACTIVE',
 "criticality" "EquipmentCriticality" NOT NULL,
 "workCenterId" UUID,
 CONSTRAINT "MaintenanceEquipment_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "MaintenanceEquipment_workCenterId_fkey" FOREIGN KEY ("workCenterId") REFERENCES "WorkCenter"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "MaintenanceEquipment_code_key" ON "MaintenanceEquipment"("code");
CREATE INDEX "MaintenanceEquipment_status_criticality_idx" ON "MaintenanceEquipment"("status","criticality");
CREATE INDEX "MaintenanceEquipment_workCenterId_idx" ON "MaintenanceEquipment"("workCenterId");

CREATE TABLE "MaintenancePlan" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(6) NOT NULL,
 "idempotencyKey" TEXT NOT NULL,
 "equipmentId" UUID NOT NULL,
 "name" TEXT NOT NULL,
 "frequencyDays" INTEGER NOT NULL,
 "meterInterval" DECIMAL(20,6),
 "nextDueAt" TIMESTAMPTZ(6) NOT NULL,
 "instructions" TEXT NOT NULL,
 "active" BOOLEAN NOT NULL DEFAULT true,
 CONSTRAINT "MaintenancePlan_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "MaintenancePlan_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "MaintenanceEquipment"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "MaintenancePlan_idempotencyKey_key" ON "MaintenancePlan"("idempotencyKey");
CREATE INDEX "MaintenancePlan_equipmentId_nextDueAt_idx" ON "MaintenancePlan"("equipmentId","nextDueAt");

CREATE TABLE "MaintenanceWorkOrder" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(6) NOT NULL,
 "idempotencyKey" TEXT NOT NULL,
 "reference" TEXT NOT NULL,
 "equipmentId" UUID NOT NULL,
 "planId" UUID,
 "type" "MaintenanceType" NOT NULL,
 "priority" "MaintenancePriority" NOT NULL,
 "status" "MaintenanceWorkOrderStatus" NOT NULL DEFAULT 'DRAFT',
 "description" TEXT NOT NULL,
 "scheduledStartAt" TIMESTAMPTZ(6) NOT NULL,
 "scheduledEndAt" TIMESTAMPTZ(6) NOT NULL,
 "actualStartAt" TIMESTAMPTZ(6),
 "actualEndAt" TIMESTAMPTZ(6),
 "downtimeMinutes" INTEGER NOT NULL DEFAULT 0,
 "failureCause" TEXT,
 "workPerformed" TEXT,
 "createdById" UUID NOT NULL,
 "completedById" UUID,
 CONSTRAINT "MaintenanceWorkOrder_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "MaintenanceWorkOrder_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "MaintenanceEquipment"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT "MaintenanceWorkOrder_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MaintenancePlan"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "MaintenanceWorkOrder_idempotencyKey_key" ON "MaintenanceWorkOrder"("idempotencyKey");
CREATE UNIQUE INDEX "MaintenanceWorkOrder_reference_key" ON "MaintenanceWorkOrder"("reference");
CREATE INDEX "MaintenanceWorkOrder_equipmentId_status_scheduledStartAt_idx" ON "MaintenanceWorkOrder"("equipmentId","status","scheduledStartAt");
CREATE INDEX "MaintenanceWorkOrder_status_priority_idx" ON "MaintenanceWorkOrder"("status","priority");

CREATE TABLE "MaintenanceSparePart" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "code" TEXT NOT NULL,
 "name" TEXT NOT NULL,
 "unitCode" TEXT NOT NULL DEFAULT 'EA',
 "availableQuantity" DECIMAL(20,6) NOT NULL,
 "reservedQuantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
 CONSTRAINT "MaintenanceSparePart_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MaintenanceSparePart_code_key" ON "MaintenanceSparePart"("code");
CREATE INDEX "MaintenanceSparePart_code_idx" ON "MaintenanceSparePart"("code");

CREATE TABLE "MaintenancePartIssue" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "idempotencyKey" TEXT NOT NULL,
 "workOrderId" UUID NOT NULL,
 "partId" UUID NOT NULL,
 "quantity" DECIMAL(20,6) NOT NULL,
 "actorId" UUID NOT NULL,
 "reason" TEXT NOT NULL,
 CONSTRAINT "MaintenancePartIssue_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "MaintenancePartIssue_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "MaintenanceWorkOrder"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT "MaintenancePartIssue_partId_fkey" FOREIGN KEY ("partId") REFERENCES "MaintenanceSparePart"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "MaintenancePartIssue_idempotencyKey_key" ON "MaintenancePartIssue"("idempotencyKey");
CREATE INDEX "MaintenancePartIssue_workOrderId_idx" ON "MaintenancePartIssue"("workOrderId");
CREATE INDEX "MaintenancePartIssue_partId_idx" ON "MaintenancePartIssue"("partId");
