BEGIN;
ALTER TABLE "PurchaseRequest" ADD COLUMN "workflowManaged" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "RawMaterialLot" ADD COLUMN "incomingSpecificationId" UUID;
ALTER TABLE "RawMaterialLot" ADD CONSTRAINT "RawMaterialLot_incomingSpecificationId_fkey" FOREIGN KEY ("incomingSpecificationId") REFERENCES "QCSpecification"(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE UNIQUE INDEX incoming_attempt_number ON "QCAttempt"("rawLotId","attemptNumber") WHERE "rawLotId" IS NOT NULL;
CREATE TRIGGER stable_purchase_workflow BEFORE UPDATE OR DELETE ON "PurchaseRequest" FOR EACH ROW EXECUTE FUNCTION preserve_columns('workflowManaged');
CREATE TRIGGER frozen_incoming_specification BEFORE UPDATE OR DELETE ON "RawMaterialLot" FOR EACH ROW EXECUTE FUNCTION preserve_columns('incomingSpecificationId');
CREATE FUNCTION guard_purchase_workflow() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total numeric; actual numeric; parent "PurchaseRequest";
BEGIN
 IF TG_TABLE_NAME='PurchaseRequest' THEN
  IF NOT NEW."workflowManaged" THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' THEN
   IF NEW.status<>'SUBMITTED' OR NEW."purchaseReference" IS NOT NULL OR NEW.version<>0 THEN RAISE EXCEPTION 'Purchase requests start submitted, without authorization' USING ERRCODE='23514'; END IF;
   RETURN NEW;
  END IF;
  IF (to_jsonb(NEW)-ARRAY['status','version','purchaseReference']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','purchaseReference']) THEN RAISE EXCEPTION 'Submitted purchase content is immutable' USING ERRCODE='23514'; END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT ((OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','REJECTED')) OR (OLD.status IN ('APPROVED','PARTIALLY_RECEIVED') AND NEW.status IN ('PARTIALLY_RECEIVED','RECEIVED'))) THEN RAISE EXCEPTION 'Invalid purchase transition' USING ERRCODE='23514'; END IF;
  IF NEW.status IN ('APPROVED','PARTIALLY_RECEIVED','RECEIVED') AND NOT EXISTS(SELECT 1 FROM "BudgetApproval" b WHERE b."requestId"=NEW.id AND b.decision='APPROVED') THEN RAISE EXCEPTION 'Finance approval required' USING ERRCODE='23514'; END IF;
  IF NEW.status='REJECTED' AND NOT EXISTS(SELECT 1 FROM "BudgetApproval" b WHERE b."requestId"=NEW.id AND b.decision='REJECTED') THEN RAISE EXCEPTION 'Finance rejection evidence required' USING ERRCODE='23514'; END IF;
  IF OLD."purchaseReference" IS NOT NULL AND NEW."purchaseReference" IS DISTINCT FROM OLD."purchaseReference" THEN RAISE EXCEPTION 'Purchase reference is immutable' USING ERRCODE='23514'; END IF;
  IF NEW."purchaseReference" IS NOT NULL AND NEW.status NOT IN ('APPROVED','PARTIALLY_RECEIVED','RECEIVED') THEN RAISE EXCEPTION 'Pending or rejected budgets cannot authorize spending' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO parent FROM "PurchaseRequest" WHERE id=NEW."requestId" FOR UPDATE;
 IF NOT parent."workflowManaged" THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM "RoleAssignment" r JOIN "User" u ON u.id=r."userId" WHERE u.active AND r."userId"=NEW."reviewerId" AND r.role='FINANCE' AND r."revokedAt" IS NULL) OR NEW."reviewerId"=parent."createdById" OR parent.status<>'SUBMITTED' OR NEW.decision NOT IN ('APPROVED','REJECTED') OR EXISTS(SELECT 1 FROM "BudgetApproval" WHERE "requestId"=parent.id) THEN RAISE EXCEPTION 'Independent Finance decision required' USING ERRCODE='23514'; END IF;
 SELECT sum("estimatedLandedCost") INTO total FROM "PurchaseRequestLine" WHERE "requestId"=parent.id;
 IF NEW.amount IS DISTINCT FROM total OR NEW.currency<>parent.currency THEN RAISE EXCEPTION 'Approve exact submitted landed budget and currency' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_purchase_workflow BEFORE INSERT OR UPDATE ON "PurchaseRequest" FOR EACH ROW EXECUTE FUNCTION guard_purchase_workflow();
CREATE TRIGGER guard_budget_authority BEFORE INSERT ON "BudgetApproval" FOR EACH ROW EXECUTE FUNCTION guard_purchase_workflow();
CREATE FUNCTION guard_purchase_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE managed boolean;
BEGIN
 SELECT "workflowManaged" INTO managed FROM "PurchaseRequest" WHERE id=COALESCE(NEW."requestId",OLD."requestId") FOR UPDATE;
 IF managed AND TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Submitted purchase lines are immutable' USING ERRCODE='23514'; END IF;
 IF managed AND (EXISTS(SELECT 1 FROM "BudgetApproval" WHERE "requestId"=NEW."requestId") OR NEW."materialRequestLineId" IS NULL OR NEW."estimatedLandedCost"<NEW.quantity*NEW."estimatedUnitCost") THEN RAISE EXCEPTION 'Linked shortage and complete immutable budget required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_purchase_line BEFORE INSERT OR UPDATE OR DELETE ON "PurchaseRequestLine" FOR EACH ROW EXECUTE FUNCTION guard_purchase_line();
CREATE FUNCTION guard_controlled_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l "PurchaseRequestLine"; p "PurchaseRequest"; received numeric;
BEGIN
 SELECT * INTO l FROM "PurchaseRequestLine" WHERE id=NEW."purchaseLineId" FOR UPDATE;
 SELECT * INTO p FROM "PurchaseRequest" WHERE id=l."requestId" FOR UPDATE;
 IF NOT p."workflowManaged" THEN RETURN NEW; END IF;
 IF p.status NOT IN ('APPROVED','PARTIALLY_RECEIVED') OR p."purchaseReference" IS NULL OR NOT EXISTS(SELECT 1 FROM "BudgetApproval" WHERE "requestId"=p.id AND decision='APPROVED') THEN RAISE EXCEPTION 'Receipt requires Finance-approved purchase reference' USING ERRCODE='23514'; END IF;
 SELECT COALESCE(sum(quantity),0) INTO received FROM "GoodsReceiptLine" WHERE "purchaseLineId"=l.id;
 IF received+NEW.quantity>l.quantity THEN RAISE EXCEPTION 'Receipt exceeds authorized quantity' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_controlled_receipt BEFORE INSERT ON "GoodsReceiptLine" FOR EACH ROW EXECUTE FUNCTION guard_controlled_receipt();
CREATE FUNCTION guard_incoming_release() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE attempt_id uuid; spec "QCSpecification";
BEGIN
 IF NEW."incomingSpecificationId" IS NULL THEN
  IF EXISTS(SELECT 1 FROM "GoodsReceiptLine" g JOIN "PurchaseRequestLine" l ON l.id=g."purchaseLineId" JOIN "PurchaseRequest" p ON p.id=l."requestId" WHERE g.id=NEW."receiptLineId" AND p."workflowManaged") THEN RAISE EXCEPTION 'Managed receipts must freeze an incoming specification' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO spec FROM "QCSpecification" WHERE id=NEW."incomingSpecificationId";
 IF spec.scope<>'INCOMING' OR spec."materialId"<>NEW."materialId" OR spec.status<>'APPROVED' OR spec."demoOnly" THEN RAISE EXCEPTION 'Approved incoming specification required' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' AND NEW.status<>'QUARANTINED' THEN RAISE EXCEPTION 'Incoming stock starts quarantined' USING ERRCODE='23514'; END IF;
 IF NEW.status<>'RELEASED' THEN RETURN NEW; END IF;
 SELECT id INTO attempt_id FROM "QCAttempt" WHERE "rawLotId"=NEW.id ORDER BY "attemptNumber" DESC,"createdAt" DESC LIMIT 1;
 IF attempt_id IS NULL OR NOT EXISTS(SELECT 1 FROM "QCReview" v JOIN "User" u ON u.id=v."reviewerId" WHERE v."attemptId"=attempt_id AND v.outcome='PASS' AND u.active AND EXISTS(SELECT 1 FROM "RoleAssignment" r WHERE r."userId"=u.id AND r.role='QC_TECHNICIAN' AND r."revokedAt" IS NULL) AND NOT EXISTS(SELECT 1 FROM "RoleAssignment" r WHERE r."userId"=u.id AND r.role='PRODUCTION' AND r."revokedAt" IS NULL)) OR
 NOT EXISTS(SELECT 1 FROM "QCCheckDefinition" WHERE "specificationId"=spec.id AND mandatory) OR
 EXISTS(SELECT 1 FROM "QCCheckDefinition" c LEFT JOIN "FrozenQCCheck" f ON f."sourceCheckId"=c.id AND f."rawLotId"=NEW.id LEFT JOIN "QCResult" r ON r."checkId"=f.id AND r."attemptId"=attempt_id WHERE c."specificationId"=spec.id AND c.mandatory AND (f.id IS NULL OR r.id IS NULL OR r.outcome<>'PASS' OR (c.kind='QUANTITATIVE' AND (r."numericValue" IS NULL OR (c."lowerLimit" IS NULL AND c."upperLimit" IS NULL) OR r."numericValue"<c."lowerLimit" OR r."numericValue">c."upperLimit")) OR (c.kind='QUALITATIVE' AND r."qualitativeValue" IS DISTINCT FROM c."expectedValue"))) OR EXISTS(SELECT 1 FROM "Nonconformity" n JOIN "QCAttempt" a ON a.id=n."attemptId" WHERE a."rawLotId"=NEW.id AND n.blocking) THEN RAISE EXCEPTION 'Complete independent incoming QC pass required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_incoming_release BEFORE INSERT OR UPDATE ON "RawMaterialLot" FOR EACH ROW EXECUTE FUNCTION guard_incoming_release();
COMMIT;
