CREATE TABLE "QualityDocument" (
 "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "createdAt" timestamptz(6) NOT NULL DEFAULT now(),
 "kind" text NOT NULL CHECK (kind IN ('SOP','CALIBRATION','COA')), "code" text NOT NULL,
 "revision" integer NOT NULL CHECK (revision>0), "body" jsonb NOT NULL,
 "createdById" uuid NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 "releaseId" uuid UNIQUE REFERENCES "QARelease"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT "QualityDocument_kind_code_revision_key" UNIQUE(kind,code,revision),
 CHECK ((kind='COA')=("releaseId" IS NOT NULL))
);
CREATE TABLE "QualityDecision" (
 "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "createdAt" timestamptz(6) NOT NULL DEFAULT now(),
 "documentId" uuid NOT NULL REFERENCES "QualityDocument"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 "decision" text NOT NULL CHECK (decision IN ('QA_APPROVE','PRODUCTION_APPROVE','WITHDRAW')),
 "actorId" uuid NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE RESTRICT, "reason" text NOT NULL,
 CONSTRAINT "QualityDecision_documentId_decision_key" UNIQUE("documentId",decision)
);
CREATE TABLE "QualityCommand" ("key" uuid PRIMARY KEY, "hash" text NOT NULL, "result" jsonb NOT NULL);
CREATE TABLE "RecallBatch" (
 "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 "recallId" uuid NOT NULL REFERENCES "RecallCase"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 "batchId" uuid NOT NULL REFERENCES "ProductionBatch"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT "RecallBatch_recallId_batchId_key" UNIQUE("recallId","batchId")
);
CREATE INDEX "RecallBatch_batchId_idx" ON "RecallBatch"("batchId");
CREATE TRIGGER quality_document_immutable BEFORE UPDATE OR DELETE ON "QualityDocument" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE TRIGGER quality_decision_immutable BEFORE UPDATE OR DELETE ON "QualityDecision" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE TRIGGER quality_command_immutable BEFORE UPDATE OR DELETE ON "QualityCommand" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE TRIGGER recall_batch_immutable BEFORE UPDATE OR DELETE ON "RecallBatch" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
-- Permit evidenced completion and recovery while retaining immutable assignment/scope.
DROP TRIGGER complaint_investigation_immutable ON "ComplaintInvestigation";
DROP TRIGGER recall_scope_immutable ON "RecallAffectedShipment";
CREATE FUNCTION protect_quality_assignment_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Quality history cannot be deleted'; END IF;
 IF TG_TABLE_NAME='ComplaintInvestigation' THEN
  IF OLD.status='COMPLETE' OR (to_jsonb(NEW)-ARRAY['status','findings','rootCause','completedAt']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','findings','rootCause','completedAt']) THEN RAISE EXCEPTION 'Investigation evidence or assignment is immutable'; END IF;
 ELSE
  IF (to_jsonb(NEW)-ARRAY['recoveredQuantity','dispositionQuantity','unrecoveredReason']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['recoveredQuantity','dispositionQuantity','unrecoveredReason']) OR NEW."recoveredQuantity"<OLD."recoveredQuantity" OR NEW."dispositionQuantity"<OLD."dispositionQuantity" OR NEW."recoveredQuantity"+NEW."dispositionQuantity">NEW."deliveredQuantity" THEN RAISE EXCEPTION 'Recall scope is immutable and recovery must reconcile'; END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER complaint_investigation_controlled BEFORE UPDATE OR DELETE ON "ComplaintInvestigation" FOR EACH ROW EXECUTE FUNCTION protect_quality_assignment_scope();
CREATE TRIGGER recall_scope_controlled BEFORE UPDATE OR DELETE ON "RecallAffectedShipment" FOR EACH ROW EXECUTE FUNCTION protect_quality_assignment_scope();
