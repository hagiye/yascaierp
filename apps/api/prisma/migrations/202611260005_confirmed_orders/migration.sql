BEGIN;
-- CreateEnum
CREATE TYPE "OrderAction" AS ENUM ('CONFIRM', 'ACCEPT', 'REQUEST_CLARIFICATION', 'RESPOND_CLARIFICATION');

-- AlterTable
ALTER TABLE "ContractReference" ADD COLUMN     "approvalEvidence" TEXT;

-- AlterTable
ALTER TABLE "SalesOrder" ADD COLUMN     "confirmedAt" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "OrderTransition" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "action" "OrderAction" NOT NULL,
    "fromStatus" "OrderStatus",
    "toStatus" "OrderStatus" NOT NULL,
    "version" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,

    CONSTRAINT "OrderTransition_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderTransition_idempotencyKey_key" ON "OrderTransition"("idempotencyKey");

-- CreateIndex
CREATE INDEX "OrderTransition_actorId_createdAt_idx" ON "OrderTransition"("actorId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OrderTransition_orderId_version_key" ON "OrderTransition"("orderId", "version");

-- AddForeignKey
ALTER TABLE "OrderTransition" ADD CONSTRAINT "OrderTransition_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesOrder"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderTransition" ADD CONSTRAINT "OrderTransition_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "OrderTransition" ADD CONSTRAINT "order_event_version" CHECK (version>=0 AND length(trim(reason))>0);
CREATE TRIGGER immutable_order_transition BEFORE UPDATE OR DELETE ON "OrderTransition" FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE FUNCTION protect_confirmed_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN IF OLD."confirmedAt" IS NOT NULL THEN RAISE EXCEPTION 'Confirmed orders cannot be deleted' USING ERRCODE='23514'; END IF; RETURN OLD; END IF;
 IF OLD."confirmedAt" IS NOT NULL THEN
  IF (to_jsonb(NEW)-ARRAY['status','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version']) THEN RAISE EXCEPTION 'Confirmed commercial terms are immutable' USING ERRCODE='23514'; END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
   IF NOT ((OLD.status='CONFIRMED' AND NEW.status IN ('ACCEPTED','CLARIFICATION_REQUIRED')) OR (OLD.status='CLARIFICATION_REQUIRED' AND NEW.status='CONFIRMED')) OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Invalid or stale order transition' USING ERRCODE='23514'; END IF;
  ELSIF NEW.version<>OLD.version THEN RAISE EXCEPTION 'Version changes require a state transition' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_confirmed_order BEFORE UPDATE OR DELETE ON "SalesOrder" FOR EACH ROW EXECUTE FUNCTION protect_confirmed_order();
CREATE FUNCTION protect_order_lines() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid; managed boolean; BEGIN
 target:=CASE WHEN TG_OP='DELETE' THEN OLD."orderId" ELSE NEW."orderId" END;
 SELECT "confirmedAt" IS NOT NULL INTO managed FROM "SalesOrder" WHERE id=target FOR SHARE;
 IF managed AND (TG_OP<>'INSERT' OR EXISTS(SELECT 1 FROM "OrderTransition" WHERE "orderId"=target)) THEN RAISE EXCEPTION 'Confirmed order lines are immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER protect_order_lines BEFORE INSERT OR UPDATE OR DELETE ON "OrderItem" FOR EACH ROW EXECUTE FUNCTION protect_order_lines();
CREATE FUNCTION protect_approved_contract_reference() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."approvedAt" IS NOT NULL THEN RAISE EXCEPTION 'Approved external reference evidence is immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER protect_approved_contract_reference BEFORE UPDATE OR DELETE ON "ContractReference" FOR EACH ROW EXECUTE FUNCTION protect_approved_contract_reference();

CREATE FUNCTION validate_order_transition_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE previous "OrderTransition"; required_role "Role"; event_name text; BEGIN
 required_role:=CASE WHEN NEW.action IN ('CONFIRM','RESPOND_CLARIFICATION') THEN 'MARKETING'::"Role" ELSE 'PRODUCTION'::"Role" END;
 IF NOT EXISTS(SELECT 1 FROM "User" u JOIN "RoleAssignment" r ON r."userId"=u.id WHERE u.id=NEW."actorId" AND u.active AND r.role=required_role AND r."revokedAt" IS NULL) THEN RAISE EXCEPTION 'Order actor lacks department authority' USING ERRCODE='23514'; END IF;
 IF NEW.version=0 THEN
  IF NEW.action<>'CONFIRM' OR NEW."fromStatus" IS NOT NULL OR NEW."toStatus"<>'CONFIRMED' THEN RAISE EXCEPTION 'First event must confirm the order' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT * INTO previous FROM "OrderTransition" WHERE "orderId"=NEW."orderId" AND version=NEW.version-1;
  IF previous.id IS NULL OR NEW."fromStatus" IS DISTINCT FROM previous."toStatus" OR NOT (
   (NEW.action='ACCEPT' AND NEW."fromStatus"='CONFIRMED' AND NEW."toStatus"='ACCEPTED') OR
   (NEW.action='REQUEST_CLARIFICATION' AND NEW."fromStatus"='CONFIRMED' AND NEW."toStatus"='CLARIFICATION_REQUIRED') OR
   (NEW.action='RESPOND_CLARIFICATION' AND NEW."fromStatus"='CLARIFICATION_REQUIRED' AND NEW."toStatus"='CONFIRMED')) THEN RAISE EXCEPTION 'Order timeline is inconsistent' USING ERRCODE='23514'; END IF;
 END IF;
 event_name:=CASE NEW.action WHEN 'CONFIRM' THEN 'ORDER_CONFIRMED' WHEN 'ACCEPT' THEN 'ORDER_ACCEPTED' WHEN 'REQUEST_CLARIFICATION' THEN 'ORDER_CLARIFICATION_REQUESTED' ELSE 'ORDER_CLARIFICATION_RESPONDED' END;
 IF NOT EXISTS(SELECT 1 FROM "OutboxEvent" WHERE "entityType"='SalesOrder' AND "entityId"=NEW."orderId" AND "eventType"=event_name AND payload->>'transitionId'=NEW.id::text AND "deduplicationKey"='orders:'||NEW."idempotencyKey") OR
 NOT EXISTS(SELECT 1 FROM "AuditEntry" WHERE "entityType"='SalesOrder' AND "entityId"=NEW."orderId" AND action=event_name AND "currentState"->>'transitionId'=NEW.id::text AND "actorId"=NEW."actorId") THEN RAISE EXCEPTION 'Order transition requires atomic audit and outbox evidence' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER validate_order_transition_evidence AFTER INSERT ON "OrderTransition" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_order_transition_evidence();

CREATE FUNCTION validate_confirmed_order_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE current_order "SalesOrder"; BEGIN
 SELECT * INTO current_order FROM "SalesOrder" WHERE id=NEW.id;
 IF current_order."confirmedAt" IS NULL THEN
  IF current_order.status IN ('CONFIRMED','ACCEPTED','CLARIFICATION_REQUIRED') THEN RAISE EXCEPTION 'Confirmed state requires confirmation evidence' USING ERRCODE='23514'; END IF;
  RETURN NULL;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM "OrderTransition" WHERE "orderId"=NEW.id AND version=current_order.version AND "toStatus"=current_order.status) OR
 NOT EXISTS(SELECT 1 FROM "OrderTransition" WHERE "orderId"=NEW.id AND version=0 AND action='CONFIRM' AND "actorId"=current_order."createdById") OR
 NOT EXISTS(SELECT 1 FROM "ContractReference" WHERE id=current_order."contractId" AND "customerId"=current_order."customerId" AND "approvedAt" IS NOT NULL AND "approvedById" IS NOT NULL AND length(trim("approvalEvidence"))>0) OR
 NOT EXISTS(SELECT 1 FROM "OrderItem" WHERE "orderId"=NEW.id) THEN RAISE EXCEPTION 'Confirmed order requires complete reference, lines and transition evidence' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER validate_confirmed_order_evidence AFTER INSERT OR UPDATE ON "SalesOrder" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_confirmed_order_evidence();
COMMIT;
