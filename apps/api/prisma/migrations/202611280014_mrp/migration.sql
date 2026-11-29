ALTER TABLE "RawMaterial"
 ADD COLUMN IF NOT EXISTS "minimumStock" DECIMAL(20,6) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "safetyStock" DECIMAL(20,6) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "moq" DECIMAL(20,6) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "orderMultiple" DECIMAL(20,6) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "supplierLeadDays" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "productionToPortDays" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "customsDays" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "receivingDays" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "inspectionDays" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "safetyBufferDays" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "imported" BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS "planningCurrency" CHAR(3) NOT NULL DEFAULT 'ETB',
 ADD COLUMN IF NOT EXISTS "exchangeRateToBase" DECIMAL(20,6) NOT NULL DEFAULT 1,
 ADD COLUMN IF NOT EXISTS "estimatedUnitCost" DECIMAL(20,6) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "estimatedLandedCost" DECIMAL(20,6) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "PlanningRun" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "idempotencyKey" TEXT NOT NULL,
 "reason" TEXT NOT NULL,
 "cutoff" TIMESTAMPTZ(6) NOT NULL,
 "fromAt" TIMESTAMPTZ(6) NOT NULL,
 "toAt" TIMESTAMPTZ(6) NOT NULL,
 "bucket" TEXT NOT NULL,
 "demandPlanId" UUID,
 "actorId" UUID NOT NULL,
 "assumptions" JSONB NOT NULL,
 CONSTRAINT "PlanningRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PlanningProjection" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "runId" UUID NOT NULL,
 "materialId" UUID NOT NULL,
 "unitId" UUID NOT NULL,
 "periodStart" TIMESTAMPTZ(6) NOT NULL,
 "periodEnd" TIMESTAMPTZ(6) NOT NULL,
 "grossRequirement" DECIMAL(20,6) NOT NULL,
 "openingInventory" DECIMAL(20,6) NOT NULL,
 "reservations" DECIMAL(20,6) NOT NULL,
 "scheduledReceipts" DECIMAL(20,6) NOT NULL,
 "safetyStock" DECIMAL(20,6) NOT NULL,
 "endingInventory" DECIMAL(20,6) NOT NULL,
 "shortage" DECIMAL(20,6) NOT NULL,
 "plannedPurchase" DECIMAL(20,6) NOT NULL,
 "latestOrderAt" TIMESTAMPTZ(6),
 "infeasible" BOOLEAN NOT NULL DEFAULT false,
 "trace" JSONB NOT NULL,
 CONSTRAINT "PlanningProjection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PurchaseRecommendation" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "runId" UUID NOT NULL,
 "materialId" UUID NOT NULL,
 "unitId" UUID NOT NULL,
 "supplierId" UUID,
 "quantity" DECIMAL(20,6) NOT NULL,
 "needAt" TIMESTAMPTZ(6) NOT NULL,
 "latestOrderAt" TIMESTAMPTZ(6) NOT NULL,
 "currency" CHAR(3) NOT NULL,
 "estimatedUnitCost" DECIMAL(20,6) NOT NULL,
 "exchangeRate" DECIMAL(20,6) NOT NULL,
 "landedCost" DECIMAL(20,6) NOT NULL,
 "baseCurrencyBudget" DECIMAL(20,6) NOT NULL,
 "infeasible" BOOLEAN NOT NULL DEFAULT false,
 "status" TEXT NOT NULL,
 "assumptions" JSONB NOT NULL,
 "paymentMilestones" JSONB NOT NULL,
 CONSTRAINT "PurchaseRecommendation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PlanningRun_idempotencyKey_key" ON "PlanningRun"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "PlanningRun_createdAt_idx" ON "PlanningRun"("createdAt");
CREATE INDEX IF NOT EXISTS "PlanningRun_demandPlanId_idx" ON "PlanningRun"("demandPlanId");
CREATE UNIQUE INDEX IF NOT EXISTS "PlanningProjection_runId_materialId_periodStart_key" ON "PlanningProjection"("runId","materialId","periodStart");
CREATE INDEX IF NOT EXISTS "PlanningProjection_runId_periodStart_idx" ON "PlanningProjection"("runId","periodStart");
CREATE INDEX IF NOT EXISTS "PlanningProjection_materialId_idx" ON "PlanningProjection"("materialId");
CREATE UNIQUE INDEX IF NOT EXISTS "PurchaseRecommendation_runId_materialId_needAt_key" ON "PurchaseRecommendation"("runId","materialId","needAt");
CREATE INDEX IF NOT EXISTS "PurchaseRecommendation_runId_idx" ON "PurchaseRecommendation"("runId");

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PlanningRun_demandPlanId_fkey') THEN ALTER TABLE "PlanningRun" ADD CONSTRAINT "PlanningRun_demandPlanId_fkey" FOREIGN KEY ("demandPlanId") REFERENCES "DemandPlan"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PlanningRun_actorId_fkey') THEN ALTER TABLE "PlanningRun" ADD CONSTRAINT "PlanningRun_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PlanningProjection_runId_fkey') THEN ALTER TABLE "PlanningProjection" ADD CONSTRAINT "PlanningProjection_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PlanningRun"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PlanningProjection_materialId_fkey') THEN ALTER TABLE "PlanningProjection" ADD CONSTRAINT "PlanningProjection_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "RawMaterial"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PlanningProjection_unitId_fkey') THEN ALTER TABLE "PlanningProjection" ADD CONSTRAINT "PlanningProjection_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PurchaseRecommendation_runId_fkey') THEN ALTER TABLE "PurchaseRecommendation" ADD CONSTRAINT "PurchaseRecommendation_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PlanningRun"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PurchaseRecommendation_materialId_fkey') THEN ALTER TABLE "PurchaseRecommendation" ADD CONSTRAINT "PurchaseRecommendation_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "RawMaterial"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PurchaseRecommendation_unitId_fkey') THEN ALTER TABLE "PurchaseRecommendation" ADD CONSTRAINT "PurchaseRecommendation_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PurchaseRecommendation_supplierId_fkey') THEN ALTER TABLE "PurchaseRecommendation" ADD CONSTRAINT "PurchaseRecommendation_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE RESTRICT; END IF;
END $$;

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PlanningRun_horizon_check') THEN ALTER TABLE "PlanningRun" ADD CONSTRAINT "PlanningRun_horizon_check" CHECK ("fromAt"<"toAt" AND bucket IN ('WEEK','MONTH') AND length(trim(reason))>0); END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PlanningProjection_values_check') THEN ALTER TABLE "PlanningProjection" ADD CONSTRAINT "PlanningProjection_values_check" CHECK ("periodStart"<"periodEnd" AND "grossRequirement">=0 AND "openingInventory">=0 AND "reservations">=0 AND "scheduledReceipts">=0 AND "safetyStock">=0 AND "shortage">=0 AND "plannedPurchase">=0); END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PurchaseRecommendation_values_check') THEN ALTER TABLE "PurchaseRecommendation" ADD CONSTRAINT "PurchaseRecommendation_values_check" CHECK ("quantity" >= 0 AND "estimatedUnitCost" >= 0 AND "exchangeRate" > 0 AND "landedCost" >= 0 AND "baseCurrencyBudget" >= 0 AND length(trim(status)) > 0); END IF;
END $$;

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='immutable_history' AND tgrelid='"PlanningRun"'::regclass) THEN CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON "PlanningRun" FOR EACH ROW EXECUTE FUNCTION reject_history_mutation(); END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='immutable_history' AND tgrelid='"PlanningProjection"'::regclass) THEN CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON "PlanningProjection" FOR EACH ROW EXECUTE FUNCTION reject_history_mutation(); END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='immutable_history' AND tgrelid='"PurchaseRecommendation"'::regclass) THEN CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON "PurchaseRecommendation" FOR EACH ROW EXECUTE FUNCTION reject_history_mutation(); END IF;
END $$;
