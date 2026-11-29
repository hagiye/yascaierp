BEGIN;
-- CreateTable
CREATE TABLE "CustomerForecast" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "customerId" UUID NOT NULL,
    "contractId" UUID,
    "actorId" UUID NOT NULL,

    CONSTRAINT "CustomerForecast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ForecastLine" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "forecastId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "unitId" UUID NOT NULL,

    CONSTRAINT "ForecastLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ForecastRevision" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lineId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "bucket" TEXT NOT NULL,
    "periodStart" TIMESTAMPTZ(6) NOT NULL,
    "periodEnd" TIMESTAMPTZ(6) NOT NULL,
    "expectedAt" TIMESTAMPTZ(6) NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "source" TEXT NOT NULL,
    "confidence" TEXT NOT NULL,
    "sourceReference" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "actorId" UUID NOT NULL,

    CONSTRAINT "ForecastRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ForecastReview" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revisionId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "decision" TEXT NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "ForecastReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ForecastConsumption" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderItemId" UUID NOT NULL,
    "lineId" UUID NOT NULL,
    "revisionId" UUID NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,

    CONSTRAINT "ForecastConsumption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemandPlan" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cutoff" TIMESTAMPTZ(6) NOT NULL,
    "fromAt" TIMESTAMPTZ(6) NOT NULL,
    "toAt" TIMESTAMPTZ(6) NOT NULL,
    "bucket" TEXT NOT NULL,
    "actorId" UUID NOT NULL,

    CONSTRAINT "DemandPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemandPlanLine" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "planId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "unitId" UUID NOT NULL,
    "orderItemId" UUID,
    "revisionId" UUID,
    "source" TEXT NOT NULL,
    "needAt" TIMESTAMPTZ(6) NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "DemandPlanLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomerForecast_reference_key" ON "CustomerForecast"("reference");

-- CreateIndex
CREATE INDEX "ForecastRevision_periodStart_periodEnd_idx" ON "ForecastRevision"("periodStart", "periodEnd");

-- CreateIndex
CREATE UNIQUE INDEX "ForecastRevision_lineId_version_key" ON "ForecastRevision"("lineId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "ForecastReview_revisionId_key" ON "ForecastReview"("revisionId");

-- CreateIndex
CREATE UNIQUE INDEX "ForecastConsumption_orderItemId_key" ON "ForecastConsumption"("orderItemId");

-- CreateIndex
CREATE UNIQUE INDEX "ForecastConsumption_orderItemId_lineId_key" ON "ForecastConsumption"("orderItemId", "lineId");

-- CreateIndex
CREATE INDEX "DemandPlanLine_planId_needAt_idx" ON "DemandPlanLine"("planId", "needAt");

-- AddForeignKey
ALTER TABLE "CustomerForecast" ADD CONSTRAINT "CustomerForecast_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CustomerForecast" ADD CONSTRAINT "CustomerForecast_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "ContractReference"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CustomerForecast" ADD CONSTRAINT "CustomerForecast_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ForecastLine" ADD CONSTRAINT "ForecastLine_forecastId_fkey" FOREIGN KEY ("forecastId") REFERENCES "CustomerForecast"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ForecastLine" ADD CONSTRAINT "ForecastLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ForecastLine" ADD CONSTRAINT "ForecastLine_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ForecastRevision" ADD CONSTRAINT "ForecastRevision_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "ForecastLine"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ForecastRevision" ADD CONSTRAINT "ForecastRevision_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ForecastReview" ADD CONSTRAINT "ForecastReview_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "ForecastRevision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ForecastReview" ADD CONSTRAINT "ForecastReview_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ForecastConsumption" ADD CONSTRAINT "ForecastConsumption_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ForecastConsumption" ADD CONSTRAINT "ForecastConsumption_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "ForecastLine"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ForecastConsumption" ADD CONSTRAINT "ForecastConsumption_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "ForecastRevision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DemandPlan" ADD CONSTRAINT "DemandPlan_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DemandPlanLine" ADD CONSTRAINT "DemandPlanLine_planId_fkey" FOREIGN KEY ("planId") REFERENCES "DemandPlan"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DemandPlanLine" ADD CONSTRAINT "DemandPlanLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DemandPlanLine" ADD CONSTRAINT "DemandPlanLine_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DemandPlanLine" ADD CONSTRAINT "DemandPlanLine_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DemandPlanLine" ADD CONSTRAINT "DemandPlanLine_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "ForecastRevision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;



DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['CustomerForecast','ForecastLine','ForecastRevision','ForecastReview','ForecastConsumption','DemandPlan','DemandPlanLine'] LOOP
 EXECUTE format('CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION reject_history_mutation()',t);
 END LOOP;
END $$;
ALTER TABLE "ForecastRevision" ADD CHECK (quantity>=0 AND quantity<'Infinity'::numeric AND version>0 AND bucket IN ('WEEK','MONTH') AND source IN ('CONTRACT_SCHEDULE','CUSTOMER_EARLY','HISTORICAL_TREND','MANUAL') AND confidence IN ('LOW','MEDIUM','HIGH') AND "periodStart"<="expectedAt" AND "expectedAt"<"periodEnd");
ALTER TABLE "ForecastReview" ADD CHECK (decision IN ('REVIEWED','REJECTED') AND length(trim(reason))>0);
ALTER TABLE "ForecastConsumption" ADD CHECK (quantity>0 AND quantity<'Infinity'::numeric);
ALTER TABLE "DemandPlan" ADD CHECK ("fromAt"<"toAt" AND bucket IN ('WEEK','MONTH'));
ALTER TABLE "DemandPlanLine" ADD CHECK (quantity>0 AND quantity<'Infinity'::numeric AND ((source='CONFIRMED' AND "orderItemId" IS NOT NULL AND "revisionId" IS NULL) OR (source='FORECAST' AND "orderItemId" IS NULL AND "revisionId" IS NOT NULL)));
CREATE FUNCTION forecast_authority() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM "User" u JOIN "RoleAssignment" a ON a."userId"=u.id WHERE u.id=NEW."actorId" AND u.active AND a."revokedAt" IS NULL AND (a.role='MARKETING' OR (TG_TABLE_NAME='DemandPlan' AND a.role='PRODUCTION'))) THEN RAISE EXCEPTION 'Forecast action requires an authorized active actor'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER forecast_actor BEFORE INSERT ON "CustomerForecast" FOR EACH ROW EXECUTE FUNCTION forecast_authority();
CREATE TRIGGER forecast_actor BEFORE INSERT ON "ForecastRevision" FOR EACH ROW EXECUTE FUNCTION forecast_authority();
CREATE TRIGGER forecast_actor BEFORE INSERT ON "ForecastReview" FOR EACH ROW EXECUTE FUNCTION forecast_authority();
CREATE TRIGGER forecast_actor BEFORE INSERT ON "DemandPlan" FOR EACH ROW EXECUTE FUNCTION forecast_authority();
CREATE FUNCTION forecast_revision_guard() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE prior "ForecastRevision"; start_local timestamp; BEGIN
 SELECT * INTO prior FROM "ForecastRevision" WHERE "lineId"=NEW."lineId" ORDER BY version DESC LIMIT 1;
 IF NEW.version<>coalesce(prior.version,0)+1 THEN RAISE EXCEPTION 'Forecast version must advance once'; END IF;
 start_local:=NEW."periodStart" AT TIME ZONE 'Africa/Nairobi';
 IF start_local<>date_trunc(CASE WHEN NEW.bucket='WEEK' THEN 'week' ELSE 'month' END,start_local) OR NEW."periodEnd"<>(start_local+CASE WHEN NEW.bucket='WEEK' THEN interval '7 days' ELSE interval '1 month' END) AT TIME ZONE 'Africa/Nairobi' THEN RAISE EXCEPTION 'Forecast period must use canonical Nairobi boundaries'; END IF;
 IF prior.id IS NOT NULL AND EXISTS(SELECT 1 FROM "ForecastConsumption" WHERE "lineId"=NEW."lineId") AND (prior."periodStart"<>NEW."periodStart" OR prior."periodEnd"<>NEW."periodEnd") THEN RAISE EXCEPTION 'Consumed periods cannot move'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "ForecastLine" l JOIN "Product" p ON p.id=l."productId" JOIN "CustomerForecast" f ON f.id=l."forecastId" JOIN "Customer" c ON c.id=f."customerId" LEFT JOIN "ContractReference" r ON r.id=f."contractId" WHERE l.id=NEW."lineId" AND p.active AND c.active AND p."unitId"=l."unitId" AND (f."contractId" IS NULL OR (r."customerId"=c.id AND r."approvedAt" IS NOT NULL)) AND (NEW.source<>'CONTRACT_SCHEDULE' OR f."contractId" IS NOT NULL)) THEN RAISE EXCEPTION 'Forecast product/customer/unit/contract mismatch'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER forecast_revision_valid BEFORE INSERT ON "ForecastRevision" FOR EACH ROW EXECUTE FUNCTION forecast_revision_guard();
CREATE FUNCTION forecast_review_guard() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE r "ForecastRevision"; c uuid; p uuid; BEGIN
 SELECT * INTO r FROM "ForecastRevision" WHERE id=NEW."revisionId";
 IF EXISTS(SELECT 1 FROM "ForecastRevision" WHERE "lineId"=r."lineId" AND version>r.version) THEN RAISE EXCEPTION 'Only latest revision can be reviewed'; END IF;
 SELECT f."customerId",l."productId" INTO c,p FROM "ForecastLine" l JOIN "CustomerForecast" f ON f.id=l."forecastId" WHERE l.id=r."lineId";
 IF NEW.decision='REVIEWED' AND EXISTS(SELECT 1 FROM "ForecastLine" l JOIN "CustomerForecast" f ON f.id=l."forecastId" JOIN LATERAL (SELECT v.* FROM "ForecastRevision" v JOIN "ForecastReview" x ON x."revisionId"=v.id AND x.decision='REVIEWED' WHERE v."lineId"=l.id ORDER BY v.version DESC LIMIT 1) active ON true WHERE l.id<>r."lineId" AND l."productId"=p AND f."customerId"=c AND active."periodStart"<r."periodEnd" AND active."periodEnd">r."periodStart") THEN RAISE EXCEPTION 'Reviewed customer/product periods cannot overlap'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER forecast_review_valid BEFORE INSERT ON "ForecastReview" FOR EACH ROW EXECUTE FUNCTION forecast_review_guard();
CREATE FUNCTION forecast_consumption_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM "OrderItem" i JOIN "SalesOrder" o ON o.id=i."orderId" JOIN "ForecastLine" l ON l.id=NEW."lineId" JOIN "CustomerForecast" f ON f.id=l."forecastId" JOIN "ForecastRevision" r ON r.id=NEW."revisionId" JOIN "ForecastReview" v ON v."revisionId"=r.id AND v.decision='REVIEWED' WHERE i.id=NEW."orderItemId" AND o."confirmedAt" IS NOT NULL AND o.status NOT IN ('DRAFT','CANCELLED') AND i.quantity=NEW.quantity AND i."productId"=l."productId" AND i."unitId"=l."unitId" AND f."customerId"=o."customerId" AND (f."contractId" IS NULL OR f."contractId"=o."contractId") AND r."lineId"=l.id AND o."deliveryDueAt">=r."periodStart" AND o."deliveryDueAt"<r."periodEnd") THEN RAISE EXCEPTION 'Forecast consumption must match confirmed demand and reviewed period'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER forecast_consumption_valid BEFORE INSERT ON "ForecastConsumption" FOR EACH ROW EXECUTE FUNCTION forecast_consumption_guard();
COMMIT;
