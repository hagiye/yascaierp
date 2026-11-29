BEGIN;
ALTER TABLE "Shipment" ADD COLUMN "workflowManaged" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "vehicleReference" TEXT;
CREATE TABLE "OrderFulfillmentEvent" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
 "orderId" UUID NOT NULL REFERENCES "SalesOrder"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 "actorId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 "shipmentId" UUID NOT NULL REFERENCES "Shipment"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 version INTEGER NOT NULL CHECK(version>0), action TEXT NOT NULL CHECK(action IN ('SHIP','REVERSE')),
 "fromStatus" "OrderStatus" NOT NULL, "toStatus" "OrderStatus" NOT NULL, reason TEXT NOT NULL CHECK(length(trim(reason))>0), "idempotencyKey" TEXT NOT NULL
);
CREATE UNIQUE INDEX "OrderFulfillmentEvent_idempotencyKey_key" ON "OrderFulfillmentEvent"("idempotencyKey");
CREATE UNIQUE INDEX "OrderFulfillmentEvent_orderId_version_key" ON "OrderFulfillmentEvent"("orderId",version);
CREATE UNIQUE INDEX "OrderFulfillmentEvent_shipmentId_action_key" ON "OrderFulfillmentEvent"("shipmentId",action);
CREATE INDEX "OrderFulfillmentEvent_actorId_idx" ON "OrderFulfillmentEvent"("actorId");
CREATE TABLE "ShipmentReturnRequest" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
 "shipmentId" UUID NOT NULL REFERENCES "Shipment"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 "actorId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE RESTRICT, reason TEXT NOT NULL, "idempotencyKey" TEXT NOT NULL
);
CREATE UNIQUE INDEX "ShipmentReturnRequest_shipmentId_key" ON "ShipmentReturnRequest"("shipmentId");
CREATE UNIQUE INDEX "ShipmentReturnRequest_idempotencyKey_key" ON "ShipmentReturnRequest"("idempotencyKey");
CREATE INDEX "ShipmentReturnRequest_actorId_idx" ON "ShipmentReturnRequest"("actorId");
CREATE TABLE "ShipmentReturnReceipt" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
 "shipmentId" UUID NOT NULL REFERENCES "Shipment"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 "requestId" UUID NOT NULL REFERENCES "ShipmentReturnRequest"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 "actorId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 "returnedAt" TIMESTAMPTZ(6) NOT NULL, reason TEXT NOT NULL, "idempotencyKey" TEXT NOT NULL
);
CREATE UNIQUE INDEX "ShipmentReturnReceipt_shipmentId_key" ON "ShipmentReturnReceipt"("shipmentId");
CREATE UNIQUE INDEX "ShipmentReturnReceipt_requestId_key" ON "ShipmentReturnReceipt"("requestId");
CREATE UNIQUE INDEX "ShipmentReturnReceipt_idempotencyKey_key" ON "ShipmentReturnReceipt"("idempotencyKey");
CREATE INDEX "ShipmentReturnReceipt_actorId_idx" ON "ShipmentReturnReceipt"("actorId");
CREATE TABLE "ShipmentReturnLine" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "receiptId" UUID NOT NULL REFERENCES "ShipmentReturnReceipt"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 "shipmentItemId" UUID NOT NULL REFERENCES "ShipmentItem"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 quantity NUMERIC(20,6) NOT NULL CHECK(quantity>0 AND quantity::text NOT IN ('NaN','Infinity','-Infinity')), location TEXT NOT NULL CHECK(length(trim(location))>0)
);
CREATE UNIQUE INDEX "ShipmentReturnLine_shipmentItemId_key" ON "ShipmentReturnLine"("shipmentItemId");
CREATE INDEX "ShipmentReturnLine_receiptId_idx" ON "ShipmentReturnLine"("receiptId");
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['OrderFulfillmentEvent','ShipmentReturnRequest','ShipmentReturnReceipt','ShipmentReturnLine'] LOOP EXECUTE format('CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION reject_history_mutation()',t); END LOOP; END $$;
CREATE UNIQUE INDEX one_finished_shipment_movement ON "FinishedStockMovement"("shipmentItemId") WHERE kind='SHIPMENT' AND "shipmentItemId" IS NOT NULL;
CREATE TRIGGER frozen_shipment BEFORE UPDATE OR DELETE ON "Shipment" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','workflowManaged','reference','orderId','createdById','createdAt','idempotencyKey','destination','transporterReference','vehicleReference','plannedAt','shippedAt');

CREATE FUNCTION expected_fulfillment(order_id uuid) RETURNS "OrderStatus" LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM "OrderItem" i WHERE i."orderId"=order_id AND i.quantity<(SELECT COALESCE(sum(si.quantity),0) FROM "ShipmentItem" si JOIN "Shipment" s ON s.id=si."shipmentId" WHERE si."orderItemId"=i.id AND s.status='CONFIRMED')) THEN RAISE EXCEPTION 'Overshipping forbidden' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM "OrderItem" WHERE "orderId"=order_id) AND NOT EXISTS(SELECT 1 FROM "OrderItem" i WHERE i."orderId"=order_id AND i.quantity<>(SELECT COALESCE(sum(si.quantity),0) FROM "ShipmentItem" si JOIN "Shipment" s ON s.id=si."shipmentId" WHERE si."orderItemId"=i.id AND s.status='CONFIRMED')) THEN RETURN 'SHIPPED'; END IF;
 IF EXISTS(SELECT 1 FROM "ShipmentItem" i JOIN "Shipment" s ON s.id=i."shipmentId" WHERE s."orderId"=order_id AND s.status='CONFIRMED') THEN RETURN 'PARTIALLY_SHIPPED'; END IF;
 RETURN 'ACCEPTED';
END $$;
CREATE OR REPLACE FUNCTION protect_confirmed_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN IF OLD."confirmedAt" IS NOT NULL THEN RAISE EXCEPTION 'Confirmed orders cannot be deleted' USING ERRCODE='23514'; END IF; RETURN OLD; END IF;
 IF OLD."confirmedAt" IS NOT NULL THEN
  IF (to_jsonb(NEW)-ARRAY['status','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version']) THEN RAISE EXCEPTION 'Confirmed commercial terms are immutable' USING ERRCODE='23514'; END IF;
  IF NEW.status IS DISTINCT FROM OLD.status OR NEW.version<>OLD.version THEN
   IF NEW.version<>OLD.version+1 OR NOT (((OLD.status='CONFIRMED' AND NEW.status IN ('ACCEPTED','CLARIFICATION_REQUIRED')) OR (OLD.status='CLARIFICATION_REQUIRED' AND NEW.status='CONFIRMED')) OR EXISTS(SELECT 1 FROM "OrderFulfillmentEvent" f WHERE f."orderId"=OLD.id AND f.version=NEW.version AND f."fromStatus"=OLD.status AND f."toStatus"=NEW.status)) THEN RAISE EXCEPTION 'Invalid or stale order transition' USING ERRCODE='23514'; END IF;
  END IF;
 END IF; RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION validate_confirmed_order_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o "SalesOrder"; BEGIN
 SELECT * INTO o FROM "SalesOrder" WHERE id=NEW.id;
 IF o."confirmedAt" IS NULL THEN IF o.status IN ('CONFIRMED','ACCEPTED','CLARIFICATION_REQUIRED') THEN RAISE EXCEPTION 'Confirmed state requires confirmation evidence' USING ERRCODE='23514'; END IF; RETURN NULL; END IF;
 IF NOT (EXISTS(SELECT 1 FROM "OrderTransition" WHERE "orderId"=o.id AND version=o.version AND "toStatus"=o.status) OR EXISTS(SELECT 1 FROM "OrderFulfillmentEvent" WHERE "orderId"=o.id AND version=o.version AND "toStatus"=o.status)) OR NOT EXISTS(SELECT 1 FROM "OrderTransition" WHERE "orderId"=o.id AND version=0 AND action='CONFIRM' AND "actorId"=o."createdById") OR NOT EXISTS(SELECT 1 FROM "ContractReference" WHERE id=o."contractId" AND "customerId"=o."customerId" AND "approvedAt" IS NOT NULL AND "approvedById" IS NOT NULL AND length(trim("approvalEvidence"))>0) OR NOT EXISTS(SELECT 1 FROM "OrderItem" WHERE "orderId"=o.id) THEN RAISE EXCEPTION 'Confirmed order needs complete immutable evidence' USING ERRCODE='23514'; END IF; RETURN NULL;
END $$;
CREATE FUNCTION guard_fulfillment_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o "SalesOrder"; s "Shipment"; needed "Role";
BEGIN
 SELECT * INTO o FROM "SalesOrder" WHERE id=NEW."orderId" FOR UPDATE; SELECT * INTO s FROM "Shipment" WHERE id=NEW."shipmentId";
 needed:=CASE WHEN NEW.action='SHIP' THEN 'DISPATCH'::"Role" ELSE 'STORE'::"Role" END;
 IF o."confirmedAt" IS NULL OR NOT s."workflowManaged" OR s."orderId"<>o.id OR NEW.version<>o.version+1 OR NEW."fromStatus"<>o.status OR NEW."toStatus"<>expected_fulfillment(o.id) OR EXISTS(SELECT 1 FROM "OrderTransition" WHERE "orderId"=o.id AND version=NEW.version) OR NOT EXISTS(SELECT 1 FROM "User" u JOIN "RoleAssignment" r ON r."userId"=u.id WHERE u.id=NEW."actorId" AND u.active AND r.role=needed AND r."revokedAt" IS NULL) THEN RAISE EXCEPTION 'Authorized consistent fulfillment event required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_fulfillment_event BEFORE INSERT ON "OrderFulfillmentEvent" FOR EACH ROW EXECUTE FUNCTION guard_fulfillment_event();
CREATE FUNCTION validate_fulfillment_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE name text; BEGIN
 name:=CASE WHEN NEW.action='SHIP' THEN 'SHIPMENT_CONFIRMED' ELSE 'SHIPMENT_REVERSED' END;
 IF NOT EXISTS(SELECT 1 FROM "SalesOrder" WHERE id=NEW."orderId" AND version=NEW.version AND status=NEW."toStatus") OR NOT EXISTS(SELECT 1 FROM "OutboxEvent" WHERE "entityType"='Shipment' AND "entityId"=NEW."shipmentId" AND "eventType"=name AND "deduplicationKey"='orders:'||NEW."idempotencyKey" AND "actorId"=NEW."actorId") OR NOT EXISTS(SELECT 1 FROM "AuditEntry" WHERE "entityType"='SalesOrder' AND "entityId"=NEW."orderId" AND "currentState"->>'fulfillmentEventId'=NEW.id::text AND "actorId"=NEW."actorId") THEN RAISE EXCEPTION 'Fulfillment requires atomic order, audit and event evidence' USING ERRCODE='23514'; END IF; RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER validate_fulfillment_event AFTER INSERT ON "OrderFulfillmentEvent" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_fulfillment_event();

CREATE FUNCTION guard_managed_shipment() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT NEW."workflowManaged" THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'CONFIRMED' OR NEW."shippedAt" IS NULL OR NEW."shippedAt">now() OR NEW."vehicleReference" IS NULL OR NOT EXISTS(SELECT 1 FROM "User" u JOIN "RoleAssignment" r ON r."userId"=u.id WHERE u.id=NEW."createdById" AND u.active AND r.role='DISPATCH' AND r."revokedAt" IS NULL) THEN RAISE EXCEPTION 'Dispatch confirmation and actual vehicle/time required' USING ERRCODE='23514'; END IF;
 ELSE
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status='CONFIRMED' AND NEW.status='REVERSED' AND EXISTS(SELECT 1 FROM "ShipmentReturnReceipt" WHERE "shipmentId"=NEW.id)) THEN RAISE EXCEPTION 'Store-verified physical return required for reversal' USING ERRCODE='23514'; END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER guard_managed_shipment BEFORE INSERT OR UPDATE ON "Shipment" FOR EACH ROW EXECUTE FUNCTION guard_managed_shipment();
CREATE FUNCTION guard_managed_shipment_item() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s "Shipment"; r "PreDeliveryReceipt"; t "PreDeliveryTransfer"; l "FinishedGoodsLot"; b "ProductionBatch"; q "QARelease"; consumed numeric; ordered numeric;
BEGIN
 SELECT * INTO s FROM "Shipment" WHERE id=NEW."shipmentId"; IF NOT s."workflowManaged" THEN RETURN NEW; END IF;
 PERFORM id FROM "SalesOrder" WHERE id=s."orderId" FOR UPDATE;
 SELECT * INTO r FROM "PreDeliveryReceipt" WHERE id=NEW."receiptId"; SELECT * INTO t FROM "PreDeliveryTransfer" WHERE id=r."transferId"; SELECT * INTO l FROM "FinishedGoodsLot" WHERE id=t."lotId" FOR UPDATE; SELECT * INTO b FROM "ProductionBatch" WHERE id=l."batchId"; SELECT * INTO q FROM "QARelease" WHERE id=l."releaseId";
 IF s.status<>'CONFIRMED' OR NOT t."workflowManaged" OR t.status NOT IN ('PARTIALLY_RECEIVED','RECEIVED') OR b.status<>'RELEASED' OR b."initializedAt" IS NULL OR q.decision<>'APPROVE' OR q."finalProductionId" IS NULL OR q.quantity<>l.quantity OR b."orderItemId"<>NEW."orderItemId" OR l."unitId"<>NEW."unitId" OR s."shippedAt"<GREATEST(r."receivedAt",COALESCE((SELECT max(ret."returnedAt") FROM "ShipmentReturnLine" rl JOIN "ShipmentReturnReceipt" ret ON ret.id=rl."receiptId" JOIN "ShipmentItem" original ON original.id=rl."shipmentItemId" WHERE original."receiptId"=r.id),r."receivedAt")) OR l."onHandQuantity"-l."reservedQuantity"<NEW.quantity OR NOT EXISTS(SELECT 1 FROM "FinishedStockMovement" WHERE "receiptId"=r.id AND "lotId"=l.id AND kind='RECEIPT' AND "quantityDelta"=r.quantity AND "actorId"=r."receivedById") THEN RAISE EXCEPTION 'Only received QA-released traceable available stock can ship' USING ERRCODE='23514'; END IF;
 SELECT COALESCE(sum(i.quantity),0) INTO consumed FROM "ShipmentItem" i JOIN "Shipment" sh ON sh.id=i."shipmentId" WHERE i."receiptId"=r.id AND sh.status='CONFIRMED'; IF consumed+NEW.quantity>r.quantity THEN RAISE EXCEPTION 'Receipt allocation exceeded' USING ERRCODE='23514'; END IF;
 SELECT quantity INTO ordered FROM "OrderItem" WHERE id=NEW."orderItemId" AND "orderId"=s."orderId";
 SELECT COALESCE(sum(i.quantity),0) INTO consumed FROM "ShipmentItem" i JOIN "Shipment" sh ON sh.id=i."shipmentId" WHERE i."orderItemId"=NEW."orderItemId" AND sh.status='CONFIRMED'; IF ordered IS NULL OR consumed+NEW.quantity>ordered THEN RAISE EXCEPTION 'Overshipping forbidden' USING ERRCODE='23514'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER guard_managed_shipment_item BEFORE INSERT ON "ShipmentItem" FOR EACH ROW EXECUTE FUNCTION guard_managed_shipment_item();
CREATE FUNCTION guard_return_line() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM "ShipmentReturnReceipt" r JOIN "ShipmentItem" i ON i."shipmentId"=r."shipmentId" JOIN "PreDeliveryReceipt" p ON p.id=i."receiptId" WHERE r.id=NEW."receiptId" AND i.id=NEW."shipmentItemId" AND i.quantity=NEW.quantity AND p.location=NEW.location) THEN RAISE EXCEPTION 'Return line must match original shipment quantity and Store location' USING ERRCODE='23514'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER guard_return_line BEFORE INSERT ON "ShipmentReturnLine" FOR EACH ROW EXECUTE FUNCTION guard_return_line();
CREATE FUNCTION validate_managed_shipment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s "Shipment"; BEGIN
 SELECT * INTO s FROM "Shipment" WHERE id=NEW.id; IF NOT s."workflowManaged" THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM "ShipmentItem" WHERE "shipmentId"=s.id) OR NOT EXISTS(SELECT 1 FROM "OrderFulfillmentEvent" WHERE "shipmentId"=s.id AND action='SHIP') OR EXISTS(SELECT 1 FROM "ShipmentItem" i JOIN "PreDeliveryReceipt" r ON r.id=i."receiptId" JOIN "PreDeliveryTransfer" t ON t.id=r."transferId" JOIN "FinishedGoodsLot" l ON l.id=t."lotId" WHERE i."shipmentId"=s.id AND (NOT EXISTS(SELECT 1 FROM "FinishedStockMovement" m WHERE m."shipmentItemId"=i.id AND m.kind='SHIPMENT' AND m."lotId"=l.id AND m."quantityDelta"=-i.quantity) OR l."onHandQuantity"<>(SELECT COALESCE(sum("quantityDelta"),0) FROM "FinishedStockMovement" WHERE "lotId"=l.id))) THEN RAISE EXCEPTION 'Shipment needs complete movement, balance and fulfillment evidence' USING ERRCODE='23514'; END IF;
 IF s.status='REVERSED' AND (NOT EXISTS(SELECT 1 FROM "ShipmentReturnReceipt" WHERE "shipmentId"=s.id) OR NOT EXISTS(SELECT 1 FROM "OrderFulfillmentEvent" WHERE "shipmentId"=s.id AND action='REVERSE')) THEN RAISE EXCEPTION 'Reversal needs Store return and fulfillment evidence' USING ERRCODE='23514'; END IF; RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER validate_managed_shipment AFTER INSERT OR UPDATE ON "Shipment" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_managed_shipment();
CREATE FUNCTION guard_shipment_return() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s "Shipment"; needed "Role"; BEGIN
 SELECT * INTO s FROM "Shipment" WHERE id=NEW."shipmentId" FOR UPDATE; needed:=CASE WHEN TG_TABLE_NAME='ShipmentReturnRequest' THEN 'DISPATCH'::"Role" ELSE 'STORE'::"Role" END;
 IF NOT s."workflowManaged" OR s.status<>'CONFIRMED' OR NOT EXISTS(SELECT 1 FROM "User" u JOIN "RoleAssignment" r ON r."userId"=u.id WHERE u.id=NEW."actorId" AND u.active AND r.role=needed AND r."revokedAt" IS NULL) THEN RAISE EXCEPTION 'Authorized Dispatch request/Store return required' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='ShipmentReturnReceipt' THEN IF NEW."returnedAt"<s."shippedAt" OR NEW."returnedAt">now() OR NOT EXISTS(SELECT 1 FROM "ShipmentReturnRequest" WHERE id=NEW."requestId" AND "shipmentId"=s.id) THEN RAISE EXCEPTION 'Physical return must match request and actual shipment time' USING ERRCODE='23514'; END IF; END IF; RETURN NEW;
END $$;
CREATE TRIGGER guard_shipment_return_request BEFORE INSERT ON "ShipmentReturnRequest" FOR EACH ROW EXECUTE FUNCTION guard_shipment_return();
CREATE TRIGGER guard_shipment_return_receipt BEFORE INSERT ON "ShipmentReturnReceipt" FOR EACH ROW EXECUTE FUNCTION guard_shipment_return();
CREATE FUNCTION validate_shipment_return() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM "ShipmentItem" i JOIN "PreDeliveryReceipt" p ON p.id=i."receiptId" WHERE i."shipmentId"=NEW."shipmentId" AND NOT EXISTS(SELECT 1 FROM "ShipmentReturnLine" l JOIN "FinishedStockMovement" original ON original."shipmentItemId"=i.id AND original.kind='SHIPMENT' JOIN "FinishedStockMovement" reversal ON reversal."reversesId"=original.id AND reversal.kind='REVERSAL' AND reversal."quantityDelta"=i.quantity WHERE l."receiptId"=NEW.id AND l."shipmentItemId"=i.id AND l.quantity=i.quantity AND l.location=p.location)) OR NOT EXISTS(SELECT 1 FROM "Shipment" WHERE id=NEW."shipmentId" AND status='REVERSED') THEN RAISE EXCEPTION 'Every line needs verified full physical return and reversal movement' USING ERRCODE='23514'; END IF; RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER validate_shipment_return AFTER INSERT ON "ShipmentReturnReceipt" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_shipment_return();
COMMIT;
