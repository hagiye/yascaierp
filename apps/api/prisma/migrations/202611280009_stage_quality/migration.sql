BEGIN;
-- Evidence predicates are also used by database transition guards. Existing legacy
-- fixtures remain unchanged; guards apply to initialized execution batches.
CREATE FUNCTION batch_measurements_passed(batch_id uuid, stage_id uuid) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE attempt_id uuid;
BEGIN
 SELECT id INTO attempt_id FROM "QCAttempt" WHERE "batchId"=batch_id AND "stageId" IS NOT DISTINCT FROM stage_id AND scope=CASE WHEN stage_id IS NULL THEN 'FINAL'::"InspectionScope" ELSE 'STAGE'::"InspectionScope" END ORDER BY "attemptNumber" DESC LIMIT 1;
 RETURN attempt_id IS NOT NULL AND EXISTS(SELECT 1 FROM "FrozenQCCheck" WHERE "batchId"=batch_id AND "stageId" IS NOT DISTINCT FROM stage_id AND mandatory)
 AND NOT EXISTS(
  SELECT 1 FROM "FrozenQCCheck" f JOIN "QCCheckDefinition" c ON c.id=f."sourceCheckId" JOIN "QCSpecification" q ON q.id=c."specificationId"
  WHERE f."batchId"=batch_id AND f."stageId" IS NOT DISTINCT FROM stage_id AND
  (q.status<>'APPROVED' OR q."demoOnly" OR q."approvedAt" IS NULL OR q."qaApprovedById" IS NULL OR q."productionApprovedById" IS NULL OR q."qaApprovedById"=q."productionApprovedById" OR q.version<>f."specificationVersion" OR f."requiredRole"<>'QC_TECHNICIAN' OR EXISTS(SELECT 1 FROM "QCCheckDefinition" source WHERE source."specificationId"=q.id AND source.mandatory AND NOT EXISTS(SELECT 1 FROM "FrozenQCCheck" missing WHERE missing."batchId"=batch_id AND missing."stageId" IS NOT DISTINCT FROM stage_id AND missing."sourceCheckId"=source.id)))
 ) AND NOT EXISTS(
  SELECT 1 FROM "FrozenQCCheck" f LEFT JOIN "QCResult" r ON r."checkId"=f.id AND r."attemptId"=attempt_id
  WHERE f."batchId"=batch_id AND f."stageId" IS NOT DISTINCT FROM stage_id AND f.mandatory AND
  (r.id IS NULL OR r.outcome<>'PASS' OR (f.kind='QUALITATIVE' AND r."qualitativeValue" IS DISTINCT FROM f."expectedValue") OR (f.kind='QUANTITATIVE' AND (r."numericValue" IS NULL OR (f."lowerLimit" IS NULL AND f."upperLimit" IS NULL) OR r."numericValue"<f."lowerLimit" OR r."numericValue">f."upperLimit")))
 );
END $$;
CREATE FUNCTION batch_qc_passed(batch_id uuid, stage_id uuid) RETURNS boolean LANGUAGE sql AS $$
 SELECT batch_measurements_passed(batch_id,stage_id) AND EXISTS(
 SELECT 1 FROM "QCAttempt" a JOIN "QCReview" v ON v."attemptId"=a.id JOIN "User" u ON u.id=v."reviewerId"
 WHERE a.id=(SELECT id FROM "QCAttempt" WHERE "batchId"=batch_id AND "stageId" IS NOT DISTINCT FROM stage_id ORDER BY "attemptNumber" DESC LIMIT 1)
 AND v.outcome='PASS' AND u.active AND EXISTS(SELECT 1 FROM "RoleAssignment" WHERE "userId"=u.id AND role='QC_TECHNICIAN' AND "revokedAt" IS NULL) AND NOT EXISTS(SELECT 1 FROM "RoleAssignment" WHERE "userId"=u.id AND role='PRODUCTION' AND "revokedAt" IS NULL));
$$;
CREATE FUNCTION guard_controlled_stage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b "ProductionBatch";
BEGIN
 SELECT * INTO b FROM "ProductionBatch" WHERE id=NEW."batchId" FOR UPDATE;
 IF b."initializedAt" IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' AND NEW.status<>'WAITING' THEN RAISE EXCEPTION 'New stage must wait' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
  IF NOT ((OLD.status='WAITING' AND NEW.status='IN_PROGRESS') OR (OLD.status='IN_PROGRESS' AND NEW.status IN ('AWAITING_QC','PASSED')) OR (OLD.status IN ('AWAITING_QC','AWAITING_RETEST') AND NEW.status IN ('PASSED','QC_FAILED')) OR (OLD.status IN ('QC_FAILED','ON_HOLD') AND NEW.status IN ('ON_HOLD','REWORK')) OR (OLD.status='REWORK' AND NEW.status='AWAITING_RETEST')) THEN RAISE EXCEPTION 'Invalid controlled stage transition' USING ERRCODE='23514'; END IF;
 END IF;
 IF NEW.status='IN_PROGRESS' AND (b.status<>'IN_PROGRESS' OR EXISTS(SELECT 1 FROM "BatchStage" prior WHERE prior."batchId"=b.id AND prior.sequence<NEW.sequence AND (prior.status<>'PASSED' OR ((prior."mandatoryQC" OR EXISTS(SELECT 1 FROM "FrozenQCCheck" WHERE "stageId"=prior.id AND mandatory)) AND NOT batch_qc_passed(b.id,prior.id))))) THEN RAISE EXCEPTION 'Prior authorized QC pass required' USING ERRCODE='23514'; END IF;
 IF NEW.status='PASSED' AND (NEW."mandatoryQC" OR EXISTS(SELECT 1 FROM "FrozenQCCheck" WHERE "stageId"=NEW.id AND mandatory)) AND NOT batch_qc_passed(b.id,NEW.id) THEN RAISE EXCEPTION 'Complete authorized QC pass required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_controlled_stage BEFORE INSERT OR UPDATE ON "BatchStage" FOR EACH ROW EXECUTE FUNCTION guard_controlled_stage();
CREATE FUNCTION guard_controlled_qc_review() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a "QCAttempt"; b "ProductionBatch";
BEGIN
 SELECT * INTO a FROM "QCAttempt" WHERE id=NEW."attemptId";
 IF a."batchId" IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO b FROM "ProductionBatch" WHERE id=a."batchId" FOR UPDATE;
 IF b."initializedAt" IS NULL THEN RETURN NEW; END IF;
 IF b.status IN ('RELEASED','REJECTED','COMPLETED') OR NOT EXISTS(SELECT 1 FROM "User" u JOIN "RoleAssignment" r ON r."userId"=u.id WHERE u.id=NEW."reviewerId" AND u.active AND r.role='QC_TECHNICIAN' AND r."revokedAt" IS NULL) OR EXISTS(SELECT 1 FROM "RoleAssignment" WHERE "userId"=NEW."reviewerId" AND role='PRODUCTION' AND "revokedAt" IS NULL) THEN RAISE EXCEPTION 'Independent active QC reviewer required' USING ERRCODE='23514'; END IF;
 IF (NEW.outcome='PASS') IS DISTINCT FROM batch_measurements_passed(b.id,a."stageId") THEN RAISE EXCEPTION 'QC review must match complete measured criteria' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_controlled_qc_review BEFORE INSERT ON "QCReview" FOR EACH ROW EXECUTE FUNCTION guard_controlled_qc_review();
CREATE FUNCTION guard_controlled_disposition() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a "QCAttempt"; b "ProductionBatch";
BEGIN
 SELECT attempt.* INTO a FROM "Nonconformity" n JOIN "QCAttempt" attempt ON attempt.id=n."attemptId" WHERE n.id=NEW."nonconformityId";
 IF a."batchId" IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO b FROM "ProductionBatch" WHERE id=a."batchId" FOR UPDATE;
 IF b."initializedAt" IS NULL THEN RETURN NEW; END IF;
 IF b.status IN ('RELEASED','REJECTED','COMPLETED') OR NOT EXISTS(SELECT 1 FROM "User" u JOIN "RoleAssignment" r ON r."userId"=u.id WHERE u.id=NEW."authorizedById" AND u.active AND r.role='QA_MANAGER' AND r."revokedAt" IS NULL) OR EXISTS(SELECT 1 FROM "RoleAssignment" WHERE "userId"=NEW."authorizedById" AND role='PRODUCTION' AND "revokedAt" IS NULL) THEN RAISE EXCEPTION 'Independent QA disposition required' USING ERRCODE='23514'; END IF;
 IF NEW.kind='RESOLVE' AND (NOT batch_qc_passed(b.id,a."stageId") OR NOT EXISTS(SELECT 1 FROM "QCAttempt" retest WHERE retest."batchId"=b.id AND retest."stageId" IS NOT DISTINCT FROM a."stageId" AND retest."attemptNumber">a."attemptNumber" AND retest."reworkId" IS NOT NULL)) THEN RAISE EXCEPTION 'Resolution needs a subsequent authorized reviewed retest' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_controlled_disposition BEFORE INSERT ON "Disposition" FOR EACH ROW EXECUTE FUNCTION guard_controlled_disposition();
ALTER TABLE "StageExecution" ADD CONSTRAINT execution_kind CHECK(kind IN ('PRODUCTION','REWORK'));
COMMIT;
