BEGIN;
-- Legacy lots keep version 0 and null quantities: no fabricated physical evidence/backfill.
ALTER TABLE "RawMaterialLot" ADD COLUMN "incomingWorkflowVersion" integer NOT NULL DEFAULT 0,
 ADD COLUMN "acceptedQuantity" numeric(20,6), ADD COLUMN "rejectedQuantity" numeric(20,6);
CREATE TABLE "IncomingInspectionTask" (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "createdAt" timestamptz(6) NOT NULL DEFAULT now(),
 "lotId" uuid NOT NULL REFERENCES "RawMaterialLot"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 kind text NOT NULL, outcome text NOT NULL DEFAULT 'PENDING', evidence jsonb, reason text, location text,
 "completedAt" timestamptz(6), "completedById" uuid REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT incoming_task_kind CHECK(kind IN ('PHYSICAL','LABORATORY')),
 CONSTRAINT incoming_physical_location CHECK(kind<>'PHYSICAL' OR (location IS NOT NULL AND length(trim(location))>0)),
 CONSTRAINT incoming_task_state CHECK(outcome IN ('PENDING','PASS','FAIL')),
 CONSTRAINT incoming_task_completion CHECK (
  (outcome='PENDING' AND "completedAt" IS NULL AND "completedById" IS NULL AND evidence IS NULL AND reason IS NULL) OR
  (outcome IN ('PASS','FAIL') AND "completedAt" IS NOT NULL AND "completedById" IS NOT NULL AND evidence IS NOT NULL AND reason IS NOT NULL AND length(trim(reason))>0))
);
CREATE UNIQUE INDEX "IncomingInspectionTask_lotId_kind_key" ON "IncomingInspectionTask"("lotId",kind);
CREATE INDEX "IncomingInspectionTask_outcome_kind_idx" ON "IncomingInspectionTask"(outcome,kind);
CREATE INDEX "IncomingInspectionTask_completedById_idx" ON "IncomingInspectionTask"("completedById");
ALTER TABLE "RawMaterialLot" ADD CONSTRAINT incoming_quantity_bounds CHECK (
 "incomingWorkflowVersion" IN (0,1) AND
 (("incomingWorkflowVersion"=0 AND "acceptedQuantity" IS NULL AND "rejectedQuantity" IS NULL) OR
 ("incomingWorkflowVersion"=1 AND "acceptedQuantity" IS NOT NULL AND "rejectedQuantity" IS NOT NULL
 AND "acceptedQuantity"::text NOT IN ('NaN','Infinity','-Infinity') AND "rejectedQuantity"::text NOT IN ('NaN','Infinity','-Infinity')
 AND (status<>'RELEASED' OR "acceptedQuantity">0)
 AND "acceptedQuantity">=0 AND "rejectedQuantity">=0 AND "acceptedQuantity"+"rejectedQuantity"<="receivedQuantity"
 AND "onHandQuantity">="receivedQuantity"-"acceptedQuantity"
 AND "reservedQuantity"<="onHandQuantity"-("receivedQuantity"-"acceptedQuantity"))));
CREATE TRIGGER frozen_incoming_workflow BEFORE UPDATE OR DELETE ON "RawMaterialLot" FOR EACH ROW EXECUTE FUNCTION preserve_columns('incomingWorkflowVersion');
CREATE FUNCTION guard_incoming_task() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l "RawMaterialLot"; a "QCAttempt";
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Inspection tasks cannot be deleted' USING ERRCODE='23514'; END IF;
 SELECT * INTO l FROM "RawMaterialLot" WHERE id=NEW."lotId" FOR UPDATE;
 IF l."incomingWorkflowVersion"<>1 THEN RAISE EXCEPTION 'Task requires new controlled receipt' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.outcome<>'PENDING' THEN RAISE EXCEPTION 'Tasks start pending' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.outcome<>'PENDING' OR NEW.outcome='PENDING' OR NEW.id<>OLD.id OR NEW."lotId"<>OLD."lotId" OR NEW.kind<>OLD.kind OR NEW."createdAt"<>OLD."createdAt" THEN RAISE EXCEPTION 'Completed inspection evidence is immutable' USING ERRCODE='23514'; END IF;
 IF l.status<>'QUARANTINED' OR NEW."completedAt">clock_timestamp() OR NEW."completedAt"<(SELECT r."receivedAt" FROM "GoodsReceiptLine" g JOIN "GoodsReceipt" r ON r.id=g."receiptId" WHERE g.id=l."receiptLineId") THEN RAISE EXCEPTION 'Inspection must follow receipt in quarantine' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."completedById" AND active) OR EXISTS(SELECT 1 FROM "RoleAssignment" WHERE "userId"=NEW."completedById" AND role='PRODUCTION' AND "revokedAt" IS NULL) THEN RAISE EXCEPTION 'Independent active inspector required' USING ERRCODE='23514'; END IF;
 IF NEW.kind='PHYSICAL' THEN
  IF NOT EXISTS(SELECT 1 FROM "RoleAssignment" WHERE "userId"=NEW."completedById" AND role='STORE' AND "revokedAt" IS NULL) OR NEW.location IS NULL OR length(trim(NEW.location))=0 THEN RAISE EXCEPTION 'Store inspection location required' USING ERRCODE='23514'; END IF;
  IF (NEW.outcome='PASS') IS DISTINCT FROM (NEW.evidence @> '{"packagingIntact":true,"identityMatches":true,"noVisibleContamination":true,"quantityVerified":true,"storageSuitable":true}'::jsonb) THEN RAISE EXCEPTION 'Physical outcome must match all recorded observations' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT * INTO a FROM "QCAttempt" WHERE "rawLotId"=l.id ORDER BY "attemptNumber" DESC LIMIT 1;
  IF NOT EXISTS(SELECT 1 FROM "IncomingInspectionTask" WHERE "lotId"=l.id AND kind='PHYSICAL' AND outcome='PASS') OR a."recordedById"=NEW."completedById" OR NOT EXISTS(SELECT 1 FROM "QCReview" WHERE "attemptId"=a.id AND "reviewerId"=NEW."completedById" AND outcome::text=NEW.outcome) THEN RAISE EXCEPTION 'Separate laboratory reviewer and physical pass required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_incoming_task BEFORE INSERT OR UPDATE OR DELETE ON "IncomingInspectionTask" FOR EACH ROW EXECUTE FUNCTION guard_incoming_task();
CREATE FUNCTION guard_incoming_quantity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE lab "IncomingInspectionTask";
BEGIN
 IF NEW."incomingWorkflowVersion"=0 THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'QUARANTINED' OR NEW."acceptedQuantity"<>0 OR NEW."rejectedQuantity"<>0 THEN RAISE EXCEPTION 'Controlled receipt begins wholly held' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW."acceptedQuantity" IS DISTINCT FROM OLD."acceptedQuantity" OR NEW."rejectedQuantity" IS DISTINCT FROM OLD."rejectedQuantity" OR NEW.status='RELEASED' THEN
  SELECT * INTO lab FROM "IncomingInspectionTask" WHERE "lotId"=NEW.id AND kind='LABORATORY';
  IF lab.outcome IS NULL OR lab.outcome='PENDING' OR (NEW."acceptedQuantity">0 AND lab.outcome<>'PASS') OR (lab.evidence->>'acceptedQuantity')::numeric IS DISTINCT FROM NEW."acceptedQuantity" OR (lab.evidence->>'rejectedQuantity')::numeric IS DISTINCT FROM NEW."rejectedQuantity" THEN RAISE EXCEPTION 'Quantity must match immutable laboratory disposition' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_incoming_quantity BEFORE INSERT OR UPDATE ON "RawMaterialLot" FOR EACH ROW EXECUTE FUNCTION guard_incoming_quantity();
COMMIT;
