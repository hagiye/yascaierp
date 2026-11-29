BEGIN;
ALTER TABLE "RawMaterial" ADD COLUMN "demoOnly" BOOLEAN NOT NULL DEFAULT false;
-- CreateEnum
CREATE TYPE "DefinitionKind" AS ENUM ('BOM', 'TEMPLATE', 'QC');

-- DropIndex
DROP INDEX "QCSpecification_materialId_scope_version_key";

-- DropIndex
DROP INDEX "QCSpecification_productId_scope_version_key";

-- AlterTable
ALTER TABLE "QCSpecification" ADD COLUMN     "code" TEXT NOT NULL DEFAULT 'DEFAULT';

-- CreateTable
CREATE TABLE "DefinitionReview" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" "DefinitionKind" NOT NULL,
    "reviewerRole" "Role" NOT NULL,
    "decision" "ApprovalStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "evidenceReference" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "bomId" UUID,
    "templateId" UUID,
    "specificationId" UUID,

    CONSTRAINT "DefinitionReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DefinitionReview_idempotencyKey_key" ON "DefinitionReview"("idempotencyKey");

-- CreateIndex
CREATE INDEX "DefinitionReview_actorId_createdAt_idx" ON "DefinitionReview"("actorId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DefinitionReview_bomId_reviewerRole_key" ON "DefinitionReview"("bomId", "reviewerRole");

-- CreateIndex
CREATE UNIQUE INDEX "DefinitionReview_templateId_reviewerRole_key" ON "DefinitionReview"("templateId", "reviewerRole");

-- CreateIndex
CREATE UNIQUE INDEX "DefinitionReview_specificationId_reviewerRole_key" ON "DefinitionReview"("specificationId", "reviewerRole");

-- CreateIndex
CREATE UNIQUE INDEX "QCSpecification_materialId_code_scope_version_key" ON "QCSpecification"("materialId", "code", "scope", "version");

-- CreateIndex
CREATE UNIQUE INDEX "QCSpecification_productId_code_scope_version_key" ON "QCSpecification"("productId", "code", "scope", "version");

-- AddForeignKey
ALTER TABLE "DefinitionReview" ADD CONSTRAINT "DefinitionReview_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DefinitionReview" ADD CONSTRAINT "DefinitionReview_bomId_fkey" FOREIGN KEY ("bomId") REFERENCES "BomRevision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DefinitionReview" ADD CONSTRAINT "DefinitionReview_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ProductionTemplateVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DefinitionReview" ADD CONSTRAINT "DefinitionReview_specificationId_fkey" FOREIGN KEY ("specificationId") REFERENCES "QCSpecification"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "DefinitionReview" ADD CONSTRAINT "review_subject" CHECK (
 (kind='BOM' AND "bomId" IS NOT NULL AND "templateId" IS NULL AND "specificationId" IS NULL) OR
 (kind='TEMPLATE' AND "templateId" IS NOT NULL AND "bomId" IS NULL AND "specificationId" IS NULL) OR
 (kind='QC' AND "specificationId" IS NOT NULL AND "bomId" IS NULL AND "templateId" IS NULL));
ALTER TABLE "DefinitionReview" ADD CONSTRAINT "review_department_decision" CHECK ("reviewerRole" IN ('PRODUCTION','QA_MANAGER') AND decision IN ('APPROVED','REJECTED') AND length(trim(reason))>0 AND length(trim("evidenceReference"))>0);
CREATE TRIGGER immutable_review BEFORE UPDATE OR DELETE ON "DefinitionReview" FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER stable_spec_code BEFORE UPDATE ON "QCSpecification" FOR EACH ROW EXECUTE FUNCTION preserve_columns('code');

CREATE OR REPLACE FUNCTION protect_definition() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_id uuid; locked boolean; BEGIN
 IF TG_TABLE_NAME IN ('BomRevision','ProductionTemplateVersion','QCSpecification') THEN
  IF OLD.status IN ('APPROVED','RETIRED','REJECTED') THEN
   IF TG_OP='UPDATE' AND OLD.status='APPROVED' AND NEW.status='RETIRED' AND (to_jsonb(NEW)-'status')=(to_jsonb(OLD)-'status') THEN RETURN NEW; END IF;
   RAISE EXCEPTION 'Submitted/approved definition is immutable; create a new version' USING ERRCODE='23514';
  ELSIF OLD.status='IN_REVIEW' THEN
   IF TG_OP='DELETE' OR (to_jsonb(NEW)-ARRAY['status','approvedAt','qaApprovedById','productionApprovedById']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','approvedAt','qaApprovedById','productionApprovedById']) THEN
    RAISE EXCEPTION 'Submitted content is immutable' USING ERRCODE='23514';
   END IF;
  END IF;
 ELSIF TG_TABLE_NAME='BomLine' THEN
  parent_id:=COALESCE(NEW."bomId",OLD."bomId");
  SELECT status <> 'DRAFT' INTO locked FROM "BomRevision" WHERE id=parent_id FOR SHARE;
 ELSIF TG_TABLE_NAME='StageDefinition' THEN
  parent_id:=COALESCE(NEW."templateId",OLD."templateId");
  SELECT status <> 'DRAFT' INTO locked FROM "ProductionTemplateVersion" WHERE id=parent_id FOR SHARE;
  locked:=locked OR EXISTS(SELECT 1 FROM "BatchStage" WHERE "sourceStageId"=COALESCE(NEW.id,OLD.id));
 ELSE
  parent_id:=COALESCE(NEW."specificationId",OLD."specificationId");
  SELECT status <> 'DRAFT' INTO locked FROM "QCSpecification" WHERE id=parent_id FOR SHARE;
  locked:=locked OR EXISTS(SELECT 1 FROM "FrozenQCCheck" WHERE "sourceCheckId"=COALESCE(NEW.id,OLD.id));
 END IF;
 IF locked THEN RAISE EXCEPTION 'Referenced or submitted definition is immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;

CREATE FUNCTION validate_definition_review() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE table_name text; target uuid; state text; demo boolean; other_actor uuid; BEGIN
 table_name:=CASE NEW.kind WHEN 'BOM' THEN 'BomRevision' WHEN 'TEMPLATE' THEN 'ProductionTemplateVersion' ELSE 'QCSpecification' END;
 target:=COALESCE(NEW."bomId",NEW."templateId",NEW."specificationId");
 EXECUTE format('SELECT status::text,"demoOnly" FROM %I WHERE id=$1 FOR UPDATE',table_name) INTO state,demo USING target;
 IF state IS DISTINCT FROM 'IN_REVIEW' OR demo IS DISTINCT FROM false THEN RAISE EXCEPTION 'Only non-demo definitions in review can be approved/rejected' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "RoleAssignment" r JOIN "User" u ON u.id=r."userId" WHERE r."userId"=NEW."actorId" AND u.active AND r.role=NEW."reviewerRole" AND r."revokedAt" IS NULL) THEN RAISE EXCEPTION 'Reviewer lacks active department authority' USING ERRCODE='23514'; END IF;
 SELECT "actorId" INTO other_actor FROM "DefinitionReview" WHERE kind=NEW.kind AND COALESCE("bomId","templateId","specificationId")=target AND "reviewerRole"<>NEW."reviewerRole" LIMIT 1;
 IF other_actor=NEW."actorId" THEN RAISE EXCEPTION 'Separate QA and Production reviewers required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_definition_review BEFORE INSERT ON "DefinitionReview" FOR EACH ROW EXECUTE FUNCTION validate_definition_review();

CREATE FUNCTION guard_definition_approval() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE k "DefinitionKind"; qa boolean; prod boolean; rejected boolean; BEGIN
 k:=CASE TG_TABLE_NAME WHEN 'BomRevision' THEN 'BOM'::"DefinitionKind" WHEN 'ProductionTemplateVersion' THEN 'TEMPLATE'::"DefinitionKind" ELSE 'QC'::"DefinitionKind" END;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'DRAFT' OR NEW."qaApprovedById" IS NOT NULL OR NEW."productionApprovedById" IS NOT NULL OR NEW."approvedAt" IS NOT NULL THEN RAISE EXCEPTION 'Create definitions as unapproved drafts' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status='DRAFT' AND NEW.status NOT IN ('DRAFT','IN_REVIEW') THEN RAISE EXCEPTION 'Draft must be submitted first' USING ERRCODE='23514'; END IF;
 IF NEW.status='IN_REVIEW' AND NEW."demoOnly" THEN RAISE EXCEPTION 'Demo definitions cannot enter live review' USING ERRCODE='23514'; END IF;
 IF OLD.status='IN_REVIEW' AND NEW.status NOT IN ('IN_REVIEW','APPROVED','REJECTED') THEN RAISE EXCEPTION 'Invalid review transition' USING ERRCODE='23514'; END IF;
 IF OLD."qaApprovedById" IS NOT NULL AND NEW."qaApprovedById" IS DISTINCT FROM OLD."qaApprovedById" OR OLD."productionApprovedById" IS NOT NULL AND NEW."productionApprovedById" IS DISTINCT FROM OLD."productionApprovedById" THEN RAISE EXCEPTION 'Review evidence cannot be replaced' USING ERRCODE='23514'; END IF;
 SELECT EXISTS(SELECT 1 FROM "DefinitionReview" WHERE kind=k AND COALESCE("bomId","templateId","specificationId")=NEW.id AND decision='APPROVED' AND "reviewerRole"='QA_MANAGER' AND "actorId"=NEW."qaApprovedById"),
 EXISTS(SELECT 1 FROM "DefinitionReview" WHERE kind=k AND COALESCE("bomId","templateId","specificationId")=NEW.id AND decision='APPROVED' AND "reviewerRole"='PRODUCTION' AND "actorId"=NEW."productionApprovedById"),
 EXISTS(SELECT 1 FROM "DefinitionReview" WHERE kind=k AND COALESCE("bomId","templateId","specificationId")=NEW.id AND decision='REJECTED') INTO qa,prod,rejected;
 IF NEW."qaApprovedById" IS NOT NULL AND NOT qa OR NEW."productionApprovedById" IS NOT NULL AND NOT prod THEN RAISE EXCEPTION 'Missing immutable review evidence' USING ERRCODE='23514'; END IF;
 IF NEW.status='APPROVED' AND (OLD.status<>'IN_REVIEW' OR NOT qa OR NOT prod OR rejected OR NEW."qaApprovedById"=NEW."productionApprovedById") THEN RAISE EXCEPTION 'Two independent approvals required' USING ERRCODE='23514'; END IF;
 IF NEW.status='REJECTED' AND NOT rejected THEN RAISE EXCEPTION 'Rejection evidence required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['BomRevision','ProductionTemplateVersion','QCSpecification'] LOOP
 EXECUTE format('CREATE TRIGGER guard_definition_approval BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION guard_definition_approval()',t);
 END LOOP;
END $$;

CREATE FUNCTION gate_live_production_definitions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='PLANNED' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status<>'PLANNED' THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM "BomRevision" b JOIN "Product" p ON p.id=b."productId" WHERE b.id=NEW."bomId" AND p.active AND b.status='APPROVED' AND NOT b."demoOnly") OR
 NOT EXISTS(SELECT 1 FROM "ProductionTemplateVersion" t WHERE t.id=NEW."templateId" AND t.status='APPROVED' AND NOT t."demoOnly") OR
 NOT EXISTS(SELECT 1 FROM "BomLine" WHERE "bomId"=NEW."bomId") OR
 NOT EXISTS(SELECT 1 FROM "StageDefinition" WHERE "templateId"=NEW."templateId" AND "mandatoryQC") OR
 EXISTS(SELECT 1 FROM "BomLine" l JOIN "RawMaterial" r ON r.id=l."materialId" WHERE l."bomId"=NEW."bomId" AND (r."demoOnly" OR NOT r.active)) OR
 EXISTS(SELECT 1 FROM "StageDefinition" s LEFT JOIN "QCSpecification" q ON q.id=s."qcSpecificationId" WHERE s."templateId"=NEW."templateId" AND s."mandatoryQC" AND (q.id IS NULL OR q.status<>'APPROVED' OR q."demoOnly" OR NOT EXISTS(SELECT 1 FROM "QCCheckDefinition" c WHERE c."specificationId"=q.id AND c.mandatory))) THEN
 RAISE EXCEPTION 'Live production requires approved non-demo BOM, template and mandatory QC definitions' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER gate_live_production_definitions BEFORE INSERT OR UPDATE ON "ProductionBatch" FOR EACH ROW EXECUTE FUNCTION gate_live_production_definitions();
COMMIT;
