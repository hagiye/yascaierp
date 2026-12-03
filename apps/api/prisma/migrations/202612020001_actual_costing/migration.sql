CREATE TABLE "CostRecord" (
 "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "createdAt" timestamptz(6) NOT NULL DEFAULT now(),
 "category" text NOT NULL CHECK (category IN ('MATERIAL','FREIGHT','DUTY','LABOR','OVERHEAD','ISSUE','SCRAP','OUTPUT')),
 "date" text NOT NULL, "reason" text NOT NULL, "actorId" uuid NOT NULL REFERENCES "User"(id),
 "lotId" uuid REFERENCES "RawMaterialLot"(id), "batchId" uuid REFERENCES "ProductionBatch"(id),
 "sourceLineId" uuid REFERENCES "LedgerLine"(id), "movementId" uuid UNIQUE REFERENCES "RawStockMovement"(id),
 "amount" numeric(24,6) NOT NULL CHECK ("amount">0 AND "amount"::text NOT IN ('NaN','Infinity','-Infinity')),
 "quantity" numeric(20,6) CHECK ("quantity">0), "accountCode" text NOT NULL REFERENCES "LedgerAccount"(code),
 "entryId" uuid UNIQUE REFERENCES "LedgerEntry"(id)
);
CREATE INDEX "CostRecord_lotId_idx" ON "CostRecord"("lotId");
CREATE INDEX "CostRecord_batchId_idx" ON "CostRecord"("batchId");
CREATE INDEX "CostRecord_sourceLineId_idx" ON "CostRecord"("sourceLineId");
CREATE UNIQUE INDEX one_costed_output ON "CostRecord"("batchId") WHERE category='OUTPUT';
CREATE TRIGGER cost_record_immutable BEFORE UPDATE OR DELETE ON "CostRecord" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
