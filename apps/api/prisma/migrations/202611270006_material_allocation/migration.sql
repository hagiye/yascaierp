BEGIN;
ALTER TABLE "MaterialRequest" ADD COLUMN "sourceItemId" UUID,
 ADD COLUMN "batchId" UUID, ADD COLUMN "bomSnapshot" JSONB;
CREATE UNIQUE INDEX "MaterialRequest_sourceItemId_key" ON "MaterialRequest"("sourceItemId");
CREATE UNIQUE INDEX "MaterialRequest_batchId_key" ON "MaterialRequest"("batchId");
ALTER TABLE "MaterialRequest" ADD CONSTRAINT "MaterialRequest_sourceItemId_fkey" FOREIGN KEY ("sourceItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "MaterialRequest" ADD CONSTRAINT "MaterialRequest_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ProductionBatch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE TRIGGER frozen_material_request BEFORE UPDATE OR DELETE ON "MaterialRequest" FOR EACH ROW EXECUTE FUNCTION preserve_columns('sourceItemId','bomSnapshot');
CREATE TRIGGER frozen_material_demand BEFORE UPDATE OR DELETE ON "MaterialRequestLine" FOR EACH ROW EXECUTE FUNCTION preserve_columns('quantity','needAt');
CREATE TRIGGER frozen_allocation_batch BEFORE UPDATE OR DELETE ON "ProductionBatch" FOR EACH ROW EXECUTE FUNCTION preserve_columns('orderItemId','bomId','templateId','unitId','plannedQuantity','bomSnapshot','templateSnapshot');
CREATE UNIQUE INDEX "raw_single_reservation_issue" ON "RawStockMovement"("reservationId") WHERE kind='ISSUE' AND "reservationId" IS NOT NULL;
CREATE FUNCTION check_material_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."sourceItemId" IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM "OrderItem" i WHERE i.id=NEW."sourceItemId" AND i."orderId"=NEW."orderId") THEN
   RAISE EXCEPTION 'Material demand must belong to its order' USING ERRCODE='23514';
  END IF;
  IF NEW."batchId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "ProductionBatch" b WHERE b.id=NEW."batchId" AND b."orderItemId"=NEW."sourceItemId" AND b."bomSnapshot"=NEW."bomSnapshot") THEN
   RAISE EXCEPTION 'Allocation batch must use frozen demand' USING ERRCODE='23514';
  END IF;
 END IF;
 IF TG_OP='UPDATE' AND OLD."batchId" IS NOT NULL AND NEW."batchId" IS DISTINCT FROM OLD."batchId" THEN
  RAISE EXCEPTION 'Allocation batch is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER check_material_allocation BEFORE INSERT OR UPDATE ON "MaterialRequest" FOR EACH ROW EXECUTE FUNCTION check_material_allocation();
COMMIT;
