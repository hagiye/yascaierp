BEGIN;
CREATE TABLE "FinalProductionRecord" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT now(), "idempotencyKey" TEXT NOT NULL,
 "batchId" UUID NOT NULL, "actorId" UUID NOT NULL, "reworkId" UUID,
 quantity NUMERIC(20,6) NOT NULL CHECK(quantity>0 AND quantity::text NOT IN ('NaN','Infinity','-Infinity')),
 "completedAt" TIMESTAMPTZ(6) NOT NULL, "packagingConfirmed" BOOLEAN NOT NULL, "identityConfirmed" BOOLEAN NOT NULL,
 "packagingReference" TEXT NOT NULL, "productLotReference" TEXT NOT NULL, deviations TEXT NOT NULL, notes TEXT NOT NULL,
 CONSTRAINT "FinalProductionRecord_batchId_fkey" FOREIGN KEY("batchId") REFERENCES "ProductionBatch"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT "FinalProductionRecord_actorId_fkey" FOREIGN KEY("actorId") REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT "FinalProductionRecord_reworkId_fkey" FOREIGN KEY("reworkId") REFERENCES "ReworkAuthorization"(id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "FinalProductionRecord_idempotencyKey_key" ON "FinalProductionRecord"("idempotencyKey");
CREATE INDEX "FinalProductionRecord_batchId_createdAt_idx" ON "FinalProductionRecord"("batchId","createdAt");
CREATE INDEX "FinalProductionRecord_actorId_idx" ON "FinalProductionRecord"("actorId");
CREATE INDEX "FinalProductionRecord_reworkId_idx" ON "FinalProductionRecord"("reworkId");
CREATE INDEX "FinalProductionRecord_productLotReference_idx" ON "FinalProductionRecord"("productLotReference");
CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON "FinalProductionRecord" FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
ALTER TABLE "QCAttempt" ADD COLUMN "finalProductionId" UUID;
ALTER TABLE "QCAttempt" ADD CONSTRAINT "QCAttempt_finalProductionId_fkey" FOREIGN KEY("finalProductionId") REFERENCES "FinalProductionRecord"(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "QARelease" ADD COLUMN "finalProductionId" UUID, ADD COLUMN "finalAttemptId" UUID, ADD COLUMN "specificationVersion" INTEGER;
ALTER TABLE "QARelease" ADD CONSTRAINT "QARelease_finalProductionId_fkey" FOREIGN KEY("finalProductionId") REFERENCES "FinalProductionRecord"(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "QARelease" ADD CONSTRAINT "QARelease_finalAttemptId_fkey" FOREIGN KEY("finalAttemptId") REFERENCES "QCAttempt"(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "QARelease_finalProductionId_idx" ON "QARelease"("finalProductionId");
CREATE INDEX "QARelease_finalAttemptId_idx" ON "QARelease"("finalAttemptId");
CREATE FUNCTION independent_batch_user(batch_id uuid, user_id uuid, needed_role "Role") RETURNS boolean LANGUAGE sql AS $$
 SELECT EXISTS(SELECT 1 FROM "User" u JOIN "RoleAssignment" r ON r."userId"=u.id WHERE u.id=user_id AND u.active AND r.role=needed_role AND r."revokedAt" IS NULL)
 AND NOT EXISTS(SELECT 1 FROM "RoleAssignment" WHERE "userId"=user_id AND role='PRODUCTION' AND "revokedAt" IS NULL)
 AND NOT EXISTS(SELECT 1 FROM "ProductionBatch" WHERE id=batch_id AND "createdById"=user_id)
 AND NOT EXISTS(SELECT 1 FROM "StageExecution" e JOIN "BatchStage" s ON s.id=e."stageId" WHERE s."batchId"=batch_id AND e."actorId"=user_id)
 AND NOT EXISTS(SELECT 1 FROM "FinalProductionRecord" WHERE "batchId"=batch_id AND "actorId"=user_id)
 AND NOT EXISTS(SELECT 1 FROM "AuditEntry" WHERE "entityId"=batch_id AND "entityType"='ProductionBatch' AND "actorId"=user_id AND action IN ('BATCH_INITIALIZED','STAGE_STARTED','STAGE_SUBMITTED','REWORK_SUBMITTED','FINAL_PRODUCTION_RECORDED'));
$$;
CREATE FUNCTION guard_historical_qc_authority() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a "QCAttempt";
BEGIN
 SELECT * INTO a FROM "QCAttempt" WHERE id=NEW."attemptId";
 IF EXISTS(SELECT 1 FROM "ProductionBatch" WHERE id=a."batchId" AND "initializedAt" IS NOT NULL) AND NOT independent_batch_user(a."batchId",NEW."reviewerId",'QC_TECHNICIAN') THEN RAISE EXCEPTION 'Production participant cannot review own QC' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_historical_qc_authority BEFORE INSERT ON "QCReview" FOR EACH ROW EXECUTE FUNCTION guard_historical_qc_authority();
CREATE FUNCTION guard_final_trace() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b "ProductionBatch"; p "FinalProductionRecord"; bid uuid;
BEGIN
 IF TG_TABLE_NAME='StageExecution' THEN SELECT "batchId" INTO bid FROM "BatchStage" WHERE id=NEW."stageId"; ELSE bid:=NEW."batchId"; END IF;
 SELECT * INTO b FROM "ProductionBatch" WHERE id=bid FOR UPDATE;
 IF b."initializedAt" IS NULL THEN RETURN NEW; END IF;
 IF b.status IN ('RELEASED','REJECTED','COMPLETED') THEN RAISE EXCEPTION 'Closed batch evidence is immutable' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='QCAttempt' THEN
  IF NEW.scope='FINAL' THEN
   SELECT * INTO p FROM "FinalProductionRecord" WHERE id=NEW."finalProductionId";
   IF p.id IS NULL OR p."batchId"<>b.id OR NEW."reworkId" IS DISTINCT FROM p."reworkId" THEN RAISE EXCEPTION 'Final inspection must bind exact production record and rework' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 IF TG_TABLE_NAME='FinalProductionRecord' THEN
  IF NOT EXISTS(SELECT 1 FROM "User" u JOIN "RoleAssignment" r ON r."userId"=u.id WHERE u.id=NEW."actorId" AND u.active AND r.role='PRODUCTION' AND r."revokedAt" IS NULL) THEN RAISE EXCEPTION 'Production actor required' USING ERRCODE='23514'; END IF;
  IF NEW."reworkId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "ReworkAuthorization" WHERE id=NEW."reworkId" AND "batchId"=b.id) THEN RAISE EXCEPTION 'Rework must belong to batch' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_final_trace BEFORE INSERT ON "FinalProductionRecord" FOR EACH ROW EXECUTE FUNCTION guard_final_trace();
CREATE TRIGGER guard_final_trace BEFORE INSERT ON "QCAttempt" FOR EACH ROW EXECUTE FUNCTION guard_final_trace();
CREATE TRIGGER guard_final_trace BEFORE INSERT ON "StageExecution" FOR EACH ROW EXECUTE FUNCTION guard_final_trace();
CREATE TRIGGER guard_final_trace BEFORE INSERT ON "FrozenQCCheck" FOR EACH ROW EXECUTE FUNCTION guard_final_trace();
CREATE FUNCTION guard_final_release() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b "ProductionBatch"; p "FinalProductionRecord"; a "QCAttempt"; spec "QCSpecification";
BEGIN
 SELECT * INTO b FROM "ProductionBatch" WHERE id=NEW."batchId" FOR UPDATE;
 IF b."initializedAt" IS NULL THEN RETURN NEW; END IF;
 IF b.status IN ('RELEASED','REJECTED','COMPLETED') OR NOT independent_batch_user(b.id,NEW."reviewerId",'QA_MANAGER') THEN RAISE EXCEPTION 'Independent QA Manager decision required' USING ERRCODE='23514'; END IF;
 SELECT * INTO p FROM "FinalProductionRecord" WHERE "batchId"=b.id ORDER BY "createdAt" DESC,id DESC LIMIT 1;
 SELECT * INTO spec FROM "QCSpecification" WHERE id=NEW."specificationId";
 IF p.id IS NULL OR NEW."finalProductionId" IS DISTINCT FROM p.id OR NEW.quantity IS DISTINCT FROM p.quantity OR NEW."specificationVersion" IS DISTINCT FROM spec.version OR NEW."specificationId"::text IS DISTINCT FROM b."templateSnapshot"#>>'{finalSpecification,id}' THEN RAISE EXCEPTION 'QA decision must freeze exact quantity, production record and specification version' USING ERRCODE='23514'; END IF;
 IF NEW.decision<>'APPROVE' THEN RETURN NEW; END IF;
 SELECT * INTO a FROM "QCAttempt" WHERE "batchId"=b.id AND scope='FINAL' ORDER BY "attemptNumber" DESC LIMIT 1;
 IF spec.status<>'APPROVED' OR spec."demoOnly" OR spec."approvedAt" IS NULL OR b."finishedQuantity" IS DISTINCT FROM p.quantity OR p.quantity<=0 OR NOT p."packagingConfirmed" OR NOT p."identityConfirmed" OR a.id IS NULL OR a."finalProductionId" IS DISTINCT FROM p.id OR NEW."finalAttemptId" IS DISTINCT FROM a.id OR NOT batch_qc_passed(b.id,NULL) THEN RAISE EXCEPTION 'Complete current final QC, quantity and packaging evidence required' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "BatchStage" WHERE "batchId"=b.id) OR (SELECT count(*) FROM "BatchStage" WHERE "batchId"=b.id)<>jsonb_array_length(b."templateSnapshot"#>'{template,stageDefinition_template}') OR EXISTS(SELECT 1 FROM "BatchStage" s WHERE s."batchId"=b.id AND (s.status<>'PASSED' OR ((s."mandatoryQC" OR EXISTS(SELECT 1 FROM "FrozenQCCheck" WHERE "stageId"=s.id AND mandatory)) AND NOT batch_qc_passed(b.id,s.id)))) THEN RAISE EXCEPTION 'All frozen stage passes required' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM "Nonconformity" n JOIN "QCAttempt" attempt ON attempt.id=n."attemptId" WHERE attempt."batchId"=b.id AND n.blocking AND (SELECT kind FROM "Disposition" WHERE "nonconformityId"=n.id ORDER BY "createdAt" DESC,id DESC LIMIT 1) IS DISTINCT FROM 'RESOLVE'::"DispositionKind") THEN RAISE EXCEPTION 'Unresolved blocking nonconformity' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "MaterialRequest" WHERE "batchId"=b.id) OR EXISTS(SELECT 1 FROM "MaterialRequestLine" l JOIN "MaterialRequest" r ON r.id=l."requestId" WHERE r."batchId"=b.id AND l.quantity IS DISTINCT FROM (SELECT COALESCE(sum(s.quantity),0) FROM "StockReservation" s JOIN "RawStockMovement" m ON m."reservationId"=s.id AND m.kind='ISSUE' AND m."quantityDelta"=-s.quantity WHERE s."requestLineId"=l.id AND s."batchId"=b.id AND s.status='ISSUED')) THEN RAISE EXCEPTION 'Complete issued material traceability required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_final_release BEFORE INSERT ON "QARelease" FOR EACH ROW EXECUTE FUNCTION guard_final_release();
CREATE FUNCTION freeze_released_batch() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b "ProductionBatch";
BEGIN
 IF TG_TABLE_NAME='ProductionBatch' THEN
  IF OLD.status='RELEASED' AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Released batch is immutable' USING ERRCODE='23514'; END IF;
  IF NEW.status='RELEASED' AND NEW."initializedAt" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "QARelease" WHERE "batchId"=NEW.id AND decision='APPROVE') THEN RAISE EXCEPTION 'Authorized QA release required' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT * INTO b FROM "ProductionBatch" WHERE id=NEW."batchId";
  IF b.status='RELEASED' THEN RAISE EXCEPTION 'Released stage is immutable' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER freeze_released_batch BEFORE UPDATE ON "ProductionBatch" FOR EACH ROW EXECUTE FUNCTION freeze_released_batch();
CREATE TRIGGER freeze_released_stage BEFORE UPDATE ON "BatchStage" FOR EACH ROW EXECUTE FUNCTION freeze_released_batch();
COMMIT;
