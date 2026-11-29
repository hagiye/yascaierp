BEGIN;
ALTER TABLE "ProductionBatch" ADD COLUMN "initializedAt" TIMESTAMPTZ(6);
CREATE TABLE "StageExecution" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
 "idempotencyKey" TEXT NOT NULL, "stageId" UUID NOT NULL, "actorId" UUID NOT NULL,
 operator TEXT NOT NULL, quantity NUMERIC(20,6) NOT NULL CHECK(quantity>0 AND quantity::text NOT IN ('NaN','Infinity','-Infinity')),
 measurements JSONB NOT NULL, deviations TEXT NOT NULL, reason TEXT NOT NULL,
 "completedAt" TIMESTAMPTZ(6) NOT NULL, kind TEXT NOT NULL DEFAULT 'PRODUCTION',
 CONSTRAINT "StageExecution_stageId_fkey" FOREIGN KEY("stageId") REFERENCES "BatchStage"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT "StageExecution_actorId_fkey" FOREIGN KEY("actorId") REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "StageExecution_idempotencyKey_key" ON "StageExecution"("idempotencyKey");
CREATE INDEX "StageExecution_stageId_idx" ON "StageExecution"("stageId");
CREATE INDEX "StageExecution_actorId_idx" ON "StageExecution"("actorId");
CREATE TRIGGER immutable_stage_execution BEFORE UPDATE OR DELETE ON "StageExecution" FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE FUNCTION guard_execution_initialization() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF OLD."initializedAt" IS NOT NULL AND NEW."initializedAt" IS DISTINCT FROM OLD."initializedAt" THEN RAISE EXCEPTION 'Execution initialization is immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_execution_initialization BEFORE UPDATE ON "ProductionBatch" FOR EACH ROW EXECUTE FUNCTION guard_execution_initialization();
COMMIT;
