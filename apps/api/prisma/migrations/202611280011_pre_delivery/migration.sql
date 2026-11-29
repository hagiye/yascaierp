BEGIN;
ALTER TABLE "PreDeliveryTransfer" ADD COLUMN "workflowManaged" BOOLEAN NOT NULL DEFAULT false;
CREATE TRIGGER frozen_transfer BEFORE UPDATE OR DELETE ON "PreDeliveryTransfer" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','workflowManaged','reference','quantity','lotId','requestedById','idempotencyKey','createdAt');
CREATE UNIQUE INDEX one_finished_receipt_movement ON "FinishedStockMovement"("receiptId") WHERE kind='RECEIPT' AND "receiptId" IS NOT NULL;
CREATE FUNCTION guard_pre_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l "FinishedGoodsLot"; t "PreDeliveryTransfer"; total numeric;
BEGIN
 IF TG_TABLE_NAME='PreDeliveryTransfer' THEN
  IF NOT NEW."workflowManaged" THEN RETURN NEW; END IF;
  SELECT * INTO l FROM "FinishedGoodsLot" WHERE id=NEW."lotId" FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM "ProductionBatch" b JOIN "QARelease" q ON q.id=l."releaseId" WHERE b.id=l."batchId" AND b."initializedAt" IS NOT NULL AND b.status='RELEASED' AND q.decision='APPROVE' AND q."finalProductionId" IS NOT NULL AND q.quantity=l.quantity) THEN RAISE EXCEPTION 'Released traceable stock required' USING ERRCODE='23514'; END IF;
  IF TG_OP='INSERT' THEN
   IF NOT EXISTS(SELECT 1 FROM "User" u JOIN "RoleAssignment" r ON r."userId"=u.id WHERE u.id=NEW."requestedById" AND u.active AND r.role='PRODUCTION' AND r."revokedAt" IS NULL) THEN RAISE EXCEPTION 'Production transfer authority required' USING ERRCODE='23514'; END IF;
   SELECT COALESCE(sum(quantity),0) INTO total FROM "PreDeliveryTransfer" WHERE "lotId"=l.id AND "workflowManaged";
   IF NEW.status<>'REQUESTED' OR total+NEW.quantity>l.quantity THEN RAISE EXCEPTION 'Transfer exceeds released stock' USING ERRCODE='23514'; END IF;
  END IF;
 ELSE
  SELECT * INTO t FROM "PreDeliveryTransfer" WHERE id=NEW."transferId" FOR UPDATE;
  IF NOT t."workflowManaged" THEN RETURN NEW; END IF;
  SELECT * INTO l FROM "FinishedGoodsLot" WHERE id=t."lotId" FOR UPDATE;
  IF t.status NOT IN ('REQUESTED','PARTIALLY_RECEIVED') OR NOT EXISTS(SELECT 1 FROM "ProductionBatch" b JOIN "QARelease" q ON q.id=l."releaseId" WHERE b.id=l."batchId" AND b.status='RELEASED' AND q.decision='APPROVE') THEN RAISE EXCEPTION 'Receipt requires an open transfer of released stock' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM "User" u JOIN "RoleAssignment" r ON r."userId"=u.id WHERE u.id=NEW."receivedById" AND u.active AND r.role='STORE' AND r."revokedAt" IS NULL) THEN RAISE EXCEPTION 'Store receiving authority required' USING ERRCODE='23514'; END IF;
  SELECT COALESCE(sum(quantity),0) INTO total FROM "PreDeliveryReceipt" WHERE "transferId"=t.id;
  IF total+NEW.quantity>t.quantity THEN RAISE EXCEPTION 'Duplicate or excessive receipt' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_pre_delivery_transfer BEFORE INSERT OR UPDATE ON "PreDeliveryTransfer" FOR EACH ROW EXECUTE FUNCTION guard_pre_delivery();
CREATE TRIGGER guard_pre_delivery_receipt BEFORE INSERT ON "PreDeliveryReceipt" FOR EACH ROW EXECUTE FUNCTION guard_pre_delivery();
COMMIT;
