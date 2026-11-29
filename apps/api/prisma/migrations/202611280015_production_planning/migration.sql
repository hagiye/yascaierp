CREATE TABLE IF NOT EXISTS "WorkCenter" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "code" TEXT NOT NULL,
 "name" TEXT NOT NULL,
 "active" BOOLEAN NOT NULL DEFAULT true,
 "capacityPerDay" DECIMAL(20,6) NOT NULL,
 "unitId" UUID NOT NULL,
 "maintenance" JSONB NOT NULL,
 "shifts" JSONB NOT NULL,
 CONSTRAINT "WorkCenter_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WorkCenter_code_key" ON "WorkCenter"("code");
CREATE INDEX IF NOT EXISTS "WorkCenter_unitId_idx" ON "WorkCenter"("unitId");
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='WorkCenter_unitId_fkey') THEN ALTER TABLE "WorkCenter" ADD CONSTRAINT "WorkCenter_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
END $$;

CREATE TABLE IF NOT EXISTS "ProductionPlan" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "idempotencyKey" TEXT NOT NULL,
 "reference" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'DRAFT',
 "version" INTEGER NOT NULL DEFAULT 0,
 "fromAt" TIMESTAMPTZ(6) NOT NULL,
 "toAt" TIMESTAMPTZ(6) NOT NULL,
 "demandPlanId" UUID,
 "actorId" UUID NOT NULL,
 "approvedById" UUID,
 "approvedAt" TIMESTAMPTZ(6),
 "reason" TEXT NOT NULL,
 "exceptions" JSONB NOT NULL,
 CONSTRAINT "ProductionPlan_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ProductionPlan_idempotencyKey_key" ON "ProductionPlan"("idempotencyKey");
CREATE UNIQUE INDEX IF NOT EXISTS "ProductionPlan_reference_key" ON "ProductionPlan"("reference");
CREATE INDEX IF NOT EXISTS "ProductionPlan_status_fromAt_idx" ON "ProductionPlan"("status","fromAt");
CREATE INDEX IF NOT EXISTS "ProductionPlan_demandPlanId_idx" ON "ProductionPlan"("demandPlanId");
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ProductionPlan_demandPlanId_fkey') THEN ALTER TABLE "ProductionPlan" ADD CONSTRAINT "ProductionPlan_demandPlanId_fkey" FOREIGN KEY ("demandPlanId") REFERENCES "DemandPlan"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ProductionPlan_actorId_fkey') THEN ALTER TABLE "ProductionPlan" ADD CONSTRAINT "ProductionPlan_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ProductionPlan_approvedById_fkey') THEN ALTER TABLE "ProductionPlan" ADD CONSTRAINT "ProductionPlan_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
END $$;

CREATE TABLE IF NOT EXISTS "PlannedBatch" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "planId" UUID NOT NULL,
 "orderItemId" UUID,
 "productId" UUID NOT NULL,
 "unitId" UUID NOT NULL,
 "workCenterId" UUID NOT NULL,
 "plannedQuantity" DECIMAL(20,6) NOT NULL,
 "plannedStartAt" TIMESTAMPTZ(6) NOT NULL,
 "plannedEndAt" TIMESTAMPTZ(6) NOT NULL,
 "actualStartAt" TIMESTAMPTZ(6),
 "actualEndAt" TIMESTAMPTZ(6),
 "actualQuantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
 "status" TEXT NOT NULL DEFAULT 'DRAFT',
 "delayReason" TEXT,
 "responsibility" TEXT,
 "revisionVersion" INTEGER NOT NULL DEFAULT 0,
 "trace" JSONB NOT NULL,
 CONSTRAINT "PlannedBatch_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PlannedBatch_planId_orderItemId_plannedStartAt_key" ON "PlannedBatch"("planId","orderItemId","plannedStartAt");
CREATE INDEX IF NOT EXISTS "PlannedBatch_workCenterId_plannedStartAt_idx" ON "PlannedBatch"("workCenterId","plannedStartAt");
CREATE INDEX IF NOT EXISTS "PlannedBatch_productId_idx" ON "PlannedBatch"("productId");
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PlannedBatch_planId_fkey') THEN ALTER TABLE "PlannedBatch" ADD CONSTRAINT "PlannedBatch_planId_fkey" FOREIGN KEY ("planId") REFERENCES "ProductionPlan"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PlannedBatch_orderItemId_fkey') THEN ALTER TABLE "PlannedBatch" ADD CONSTRAINT "PlannedBatch_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PlannedBatch_productId_fkey') THEN ALTER TABLE "PlannedBatch" ADD CONSTRAINT "PlannedBatch_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PlannedBatch_unitId_fkey') THEN ALTER TABLE "PlannedBatch" ADD CONSTRAINT "PlannedBatch_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PlannedBatch_workCenterId_fkey') THEN ALTER TABLE "PlannedBatch" ADD CONSTRAINT "PlannedBatch_workCenterId_fkey" FOREIGN KEY ("workCenterId") REFERENCES "WorkCenter"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
END $$;

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ProductionPlan_horizon_check') THEN ALTER TABLE "ProductionPlan" ADD CONSTRAINT "ProductionPlan_horizon_check" CHECK ("fromAt"<"toAt" AND "status" IN ('DRAFT','APPROVED','SUPERSEDED','REJECTED')); END IF;
END $$;
