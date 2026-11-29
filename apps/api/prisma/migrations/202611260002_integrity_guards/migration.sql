BEGIN;

-- Prisma does not express CHECK constraints, partial indexes or triggers.
-- Numeric facts must be finite; quantity/cost domains cannot accept NaN or infinity.
DO $$ DECLARE c record; BEGIN
 FOR c IN SELECT table_name, column_name FROM information_schema.columns
 WHERE table_schema = 'public' AND data_type = 'numeric'
 LOOP
  EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%I IS NULL OR %I::text NOT IN (''NaN'', ''Infinity'', ''-Infinity''))', c.table_name, c.table_name || '_' || c.column_name || '_finite', c.column_name, c.column_name);
  IF c.column_name IN ('quantity', 'baseQuantity', 'plannedQuantity', 'receivedQuantity', 'factor', 'yieldFactor') THEN
   EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%I > 0)', c.table_name, c.table_name || '_' || c.column_name || '_positive', c.column_name);
  ELSIF c.column_name IN ('onHandQuantity', 'reservedQuantity', 'finishedQuantity', 'unitPrice', 'estimatedUnitCost', 'estimatedLandedCost', 'amount') THEN
   EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%I >= 0)', c.table_name, c.table_name || '_' || c.column_name || '_nonnegative', c.column_name);
  END IF;
 END LOOP;
 FOR c IN SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public' AND data_type='integer'
 LOOP
  IF c.column_name IN ('lineNumber','sequence','revision','version','attempt','attemptNumber','specificationVersion') THEN
   EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%I >= %s)', c.table_name, c.table_name || '_' || c.column_name || '_range', c.column_name, CASE WHEN c.column_name='version' THEN 0 ELSE 1 END);
  ELSIF c.column_name IN ('attempts','supplierLeadDays','shippingDays','customsDays','inspectionDays') THEN
   EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%I >= 0)', c.table_name, c.table_name || '_' || c.column_name || '_range', c.column_name);
  END IF;
 END LOOP;
END $$;

ALTER TABLE "RawMaterialLot" ADD CONSTRAINT "raw_balance_bounds" CHECK ("reservedQuantity" <= "onHandQuantity" AND "onHandQuantity" <= "receivedQuantity");
ALTER TABLE "FinishedGoodsLot" ADD CONSTRAINT "finished_balance_bounds" CHECK ("reservedQuantity" <= "onHandQuantity" AND "onHandQuantity" <= quantity);
ALTER TABLE "UnitConversion" ADD CONSTRAINT "distinct_units" CHECK ("fromUnitId" <> "toUnitId");
ALTER TABLE "QCSpecification" ADD CONSTRAINT "specification_subject" CHECK (
 (scope = 'INCOMING' AND "materialId" IS NOT NULL AND "productId" IS NULL) OR
 (scope IN ('STAGE','FINAL') AND "productId" IS NOT NULL AND "materialId" IS NULL));
ALTER TABLE "QCAttempt" ADD CONSTRAINT "inspection_subject" CHECK (
 (scope = 'INCOMING' AND "rawLotId" IS NOT NULL AND "batchId" IS NULL AND "stageId" IS NULL) OR
 (scope = 'STAGE' AND "batchId" IS NOT NULL AND "stageId" IS NOT NULL AND "rawLotId" IS NULL) OR
 (scope = 'FINAL' AND "batchId" IS NOT NULL AND "stageId" IS NULL AND "rawLotId" IS NULL));
ALTER TABLE "FrozenQCCheck" ADD CONSTRAINT "frozen_subject" CHECK (
 (scope = 'INCOMING' AND "rawLotId" IS NOT NULL AND "batchId" IS NULL AND "stageId" IS NULL) OR
 (scope = 'STAGE' AND "batchId" IS NOT NULL AND "stageId" IS NOT NULL AND "rawLotId" IS NULL) OR
 (scope = 'FINAL' AND "batchId" IS NOT NULL AND "stageId" IS NULL AND "rawLotId" IS NULL));
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['QCCheckDefinition','FrozenQCCheck'] LOOP
 EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK ("lowerLimit" IS NULL OR "upperLimit" IS NULL OR "lowerLimit" <= "upperLimit")',t,t||'_ordered_limits');
 EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK ((kind = ''QUANTITATIVE'' AND "expectedValue" IS NULL) OR (kind = ''QUALITATIVE'' AND "lowerLimit" IS NULL AND "upperLimit" IS NULL AND "unitId" IS NULL))',t,t||'_value_kind');
 END LOOP;
END $$;
ALTER TABLE "FrozenQCCheck" ADD CONSTRAINT "frozen_complete_criteria" CHECK (
 (kind='QUANTITATIVE' AND ("lowerLimit" IS NOT NULL OR "upperLimit" IS NOT NULL) AND "unitId" IS NOT NULL) OR
 (kind='QUALITATIVE' AND "expectedValue" IS NOT NULL AND length(trim("expectedValue"))>0));
ALTER TABLE "QCResult" ADD CONSTRAINT "result_value_kind" CHECK (NOT ("numericValue" IS NOT NULL AND "qualitativeValue" IS NOT NULL));
ALTER TABLE "BudgetApproval" ADD CONSTRAINT "budget_final_decision" CHECK (decision IN ('APPROVED','REJECTED'));
ALTER TABLE "QCReview" ADD CONSTRAINT "review_final_decision" CHECK (outcome IN ('PASS','FAIL'));
ALTER TABLE "RawStockMovement" ADD CONSTRAINT "raw_movement_nonzero" CHECK ("quantityDelta" <> 0);
ALTER TABLE "FinishedStockMovement" ADD CONSTRAINT "finished_movement_nonzero" CHECK ("quantityDelta" <> 0);
CREATE UNIQUE INDEX "qc_final_attempt_number" ON "QCAttempt" ("batchId", "attemptNumber") WHERE scope='FINAL';
CREATE UNIQUE INDEX "qc_incoming_attempt_number" ON "QCAttempt" ("rawLotId", "attemptNumber") WHERE scope='INCOMING';
CREATE UNIQUE INDEX "frozen_final_source" ON "FrozenQCCheck" ("batchId", "sourceCheckId") WHERE scope='FINAL';
CREATE UNIQUE INDEX "frozen_incoming_source" ON "FrozenQCCheck" ("rawLotId", "sourceCheckId") WHERE scope='INCOMING';
CREATE UNIQUE INDEX "raw_single_reversal" ON "RawStockMovement" ("reversesId") WHERE "reversesId" IS NOT NULL;
CREATE UNIQUE INDEX "finished_single_reversal" ON "FinishedStockMovement" ("reversesId") WHERE "reversesId" IS NOT NULL;
CREATE UNIQUE INDEX "one_approved_release_per_batch" ON "QARelease" ("batchId") WHERE decision='APPROVE';


CREATE FUNCTION reject_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only; append a correction/reversal or a new attempt', TG_TABLE_NAME USING ERRCODE='23514'; END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['RawStockMovement','FinishedStockMovement','FrozenQCCheck','QCAttempt','QCResult','QCReview','Nonconformity','Disposition','ReworkAuthorization','QARelease','BudgetApproval','GoodsReceipt','GoodsReceiptLine','PreDeliveryReceipt','AuditEntry'] LOOP
 EXECUTE format('CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION reject_history_mutation()',t);
 END LOOP;
END $$;

-- Preserve relationship identities and frozen instruction fields while allowing
-- current-state/version counters to evolve in future transactional services.
CREATE FUNCTION preserve_columns() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c text; BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION '% cannot be deleted',TG_TABLE_NAME USING ERRCODE='23514'; END IF;
 FOREACH c IN ARRAY TG_ARGV LOOP
  IF to_jsonb(NEW)->c IS DISTINCT FROM to_jsonb(OLD)->c THEN
   RAISE EXCEPTION 'Immutable %.%',TG_TABLE_NAME,c USING ERRCODE='23514';
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER frozen_batch BEFORE UPDATE OR DELETE ON "ProductionBatch" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','orderItemId','bomId','templateId','unitId','bomSnapshot','templateSnapshot','createdById');
CREATE TRIGGER frozen_stage BEFORE UPDATE OR DELETE ON "BatchStage" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','batchId','sourceStageId','sequence','name','instructions','mandatoryQC','requiredRole');
CREATE TRIGGER stable_order_item BEFORE UPDATE OR DELETE ON "OrderItem" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','orderId','productId','unitId');
CREATE TRIGGER stable_order BEFORE UPDATE OR DELETE ON "SalesOrder" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','customerId','contractId');
CREATE TRIGGER stable_contract BEFORE UPDATE OR DELETE ON "ContractReference" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','customerId');
CREATE TRIGGER stable_raw_lot BEFORE UPDATE OR DELETE ON "RawMaterialLot" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','receiptLineId','materialId','unitId','receivedQuantity');
CREATE TRIGGER stable_finished_lot BEFORE UPDATE OR DELETE ON "FinishedGoodsLot" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','batchId','releaseId','unitId','quantity');
CREATE TRIGGER stable_transfer BEFORE UPDATE OR DELETE ON "PreDeliveryTransfer" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','lotId','quantity','requestedById');
CREATE TRIGGER stable_shipment BEFORE UPDATE OR DELETE ON "Shipment" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','orderId');
CREATE TRIGGER immutable_shipment_item BEFORE UPDATE OR DELETE ON "ShipmentItem" FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER stable_outbox BEFORE UPDATE OR DELETE ON "OutboxEvent" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','eventType','entityType','entityId','payload','deduplicationKey','actorId','createdAt');

-- Versioned definitions are locked after approval or first snapshot use.
CREATE FUNCTION protect_definition() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_id uuid; locked boolean; BEGIN
 IF TG_TABLE_NAME IN ('BomRevision','ProductionTemplateVersion','QCSpecification') THEN
  IF OLD.status IN ('APPROVED','RETIRED') THEN
   IF TG_OP='UPDATE' AND NEW.status='RETIRED' AND (to_jsonb(NEW)-'status')=(to_jsonb(OLD)-'status') THEN RETURN NEW; END IF;
   RAISE EXCEPTION 'Approved definition is immutable' USING ERRCODE='23514';
  END IF;
 ELSIF TG_TABLE_NAME='BomLine' THEN
  parent_id:=COALESCE(NEW."bomId",OLD."bomId");
  SELECT status IN ('APPROVED','RETIRED') INTO locked FROM "BomRevision" WHERE id=parent_id FOR SHARE;
 ELSIF TG_TABLE_NAME='StageDefinition' THEN
  parent_id:=COALESCE(NEW."templateId",OLD."templateId");
  SELECT status IN ('APPROVED','RETIRED') INTO locked FROM "ProductionTemplateVersion" WHERE id=parent_id FOR SHARE;
  locked:=locked OR EXISTS(SELECT 1 FROM "BatchStage" WHERE "sourceStageId"=COALESCE(NEW.id,OLD.id));
 ELSE
  parent_id:=COALESCE(NEW."specificationId",OLD."specificationId");
  SELECT status IN ('APPROVED','RETIRED') INTO locked FROM "QCSpecification" WHERE id=parent_id FOR SHARE;
  locked:=locked OR EXISTS(SELECT 1 FROM "FrozenQCCheck" WHERE "sourceCheckId"=COALESCE(NEW.id,OLD.id));
 END IF;
 IF locked THEN RAISE EXCEPTION 'Referenced or approved definition is immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['BomRevision','ProductionTemplateVersion','QCSpecification'] LOOP
 EXECUTE format('CREATE TRIGGER protect_definition BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protect_definition()',t);
 EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (status <> ''APPROVED'' OR (NOT "demoOnly" AND "qaApprovedById" IS NOT NULL AND "productionApprovedById" IS NOT NULL AND "approvedAt" IS NOT NULL))',t,t||'_approval_evidence');
 END LOOP;
 FOREACH t IN ARRAY ARRAY['BomLine','StageDefinition','QCCheckDefinition'] LOOP
 EXECUTE format('CREATE TRIGGER protect_definition BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protect_definition()',t);
 END LOOP;
END $$;

-- Cross-parent consistency closes otherwise valid-FK traceability mismatches.
CREATE FUNCTION check_traceability() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ok boolean; BEGIN
 CASE TG_TABLE_NAME
 WHEN 'SalesOrder' THEN
  SELECT "customerId"=NEW."customerId" INTO ok FROM "ContractReference" WHERE id=NEW."contractId";
 WHEN 'ProductionBatch' THEN
  SELECT b."productId"=i."productId" AND t."productId"=i."productId" AND NEW."unitId"=i."unitId" INTO ok
  FROM "OrderItem" i,"BomRevision" b,"ProductionTemplateVersion" t WHERE i.id=NEW."orderItemId" AND b.id=NEW."bomId" AND t.id=NEW."templateId";
 WHEN 'BatchStage' THEN
  SELECT s."templateId"=b."templateId" AND s.sequence=NEW.sequence AND s.name=NEW.name AND s.instructions=NEW.instructions AND s."mandatoryQC"=NEW."mandatoryQC" AND s."requiredRole"=NEW."requiredRole" INTO ok FROM "StageDefinition" s,"ProductionBatch" b WHERE s.id=NEW."sourceStageId" AND b.id=NEW."batchId";
 WHEN 'StageDefinition' THEN
  IF NEW."qcSpecificationId" IS NULL THEN RETURN NEW; END IF;
  SELECT q.scope='STAGE' AND q."productId"=t."productId" INTO ok FROM "QCSpecification" q,"ProductionTemplateVersion" t WHERE q.id=NEW."qcSpecificationId" AND t.id=NEW."templateId";
 WHEN 'MaterialRequestLine' THEN
  SELECT i."orderId"=r."orderId" AND b."productId"=i."productId" INTO ok FROM "OrderItem" i,"MaterialRequest" r,"BomRevision" b WHERE i.id=NEW."orderItemId" AND r.id=NEW."requestId" AND b.id=NEW."bomId";
 WHEN 'ReworkAuthorization' THEN
  SELECT d.kind='AUTHORIZE_REWORK' AND a."batchId"=NEW."batchId" INTO ok FROM "Disposition" d JOIN "Nonconformity" n ON n.id=d."nonconformityId" JOIN "QCAttempt" a ON a.id=n."attemptId" WHERE d.id=NEW."dispositionId";
 WHEN 'PurchaseRequestLine' THEN
  IF NEW."materialRequestLineId" IS NULL THEN RETURN NEW; END IF;
  SELECT "materialId"=NEW."materialId" AND "unitId"=NEW."unitId" INTO ok FROM "MaterialRequestLine" WHERE id=NEW."materialRequestLineId";
 WHEN 'GoodsReceiptLine' THEN
  SELECT "unitId"=NEW."unitId" INTO ok FROM "PurchaseRequestLine" WHERE id=NEW."purchaseLineId";
 WHEN 'BudgetApproval' THEN
  SELECT currency=NEW.currency INTO ok FROM "PurchaseRequest" WHERE id=NEW."requestId";
 WHEN 'RawStockMovement' THEN
  ok:=true;
  IF NEW."reservationId" IS NOT NULL THEN ok:=EXISTS(SELECT 1 FROM "StockReservation" WHERE id=NEW."reservationId" AND "lotId"=NEW."lotId" AND "batchId"=NEW."batchId"); END IF;
  IF NEW."reversesId" IS NOT NULL THEN ok:=ok AND NEW.kind='REVERSAL' AND EXISTS(SELECT 1 FROM "RawStockMovement" WHERE id=NEW."reversesId" AND "lotId"=NEW."lotId" AND "quantityDelta"=-NEW."quantityDelta"); END IF;
 WHEN 'RawMaterialLot' THEN
  SELECT p."materialId"=NEW."materialId" AND g."unitId"=NEW."unitId" INTO ok FROM "GoodsReceiptLine" g JOIN "PurchaseRequestLine" p ON p.id=g."purchaseLineId" WHERE g.id=NEW."receiptLineId";
 WHEN 'StockReservation' THEN
  SELECT l."materialId"=r."materialId" AND l."unitId"=r."unitId" AND b."orderItemId"=r."orderItemId" AND b."bomId"=r."bomId" INTO ok FROM "RawMaterialLot" l,"MaterialRequestLine" r,"ProductionBatch" b WHERE l.id=NEW."lotId" AND r.id=NEW."requestLineId" AND b.id=NEW."batchId";
 WHEN 'FrozenQCCheck' THEN
  SELECT c.code=NEW.code AND c."methodReference"=NEW."methodReference" AND c.kind=NEW.kind AND c.mandatory=NEW.mandatory AND c."lowerLimit" IS NOT DISTINCT FROM NEW."lowerLimit" AND c."upperLimit" IS NOT DISTINCT FROM NEW."upperLimit" AND c."expectedValue" IS NOT DISTINCT FROM NEW."expectedValue" AND c."unitId" IS NOT DISTINCT FROM NEW."unitId" AND c."sampleRule"=NEW."sampleRule" AND c."requiredRole"=NEW."requiredRole" AND q.scope=NEW.scope AND q.version=NEW."specificationVersion" AND
   ((NEW.scope='INCOMING' AND q."materialId"=(SELECT "materialId" FROM "RawMaterialLot" WHERE id=NEW."rawLotId")) OR
    (NEW.scope IN ('STAGE','FINAL') AND q."productId"=(SELECT i."productId" FROM "ProductionBatch" b JOIN "OrderItem" i ON i.id=b."orderItemId" WHERE b.id=NEW."batchId")))
   INTO ok FROM "QCCheckDefinition" c JOIN "QCSpecification" q ON q.id=c."specificationId" WHERE c.id=NEW."sourceCheckId";
  IF NEW.scope='STAGE' THEN
   ok:=ok AND EXISTS(SELECT 1 FROM "BatchStage" s JOIN "StageDefinition" d ON d.id=s."sourceStageId" JOIN "QCCheckDefinition" c ON c."specificationId"=d."qcSpecificationId" WHERE s.id=NEW."stageId" AND s."batchId"=NEW."batchId" AND c.id=NEW."sourceCheckId");
  END IF;
 WHEN 'QCAttempt' THEN
  ok:=true;
  IF NEW.scope='STAGE' THEN SELECT "batchId"=NEW."batchId" INTO ok FROM "BatchStage" WHERE id=NEW."stageId"; END IF;
  IF NEW."reworkId" IS NOT NULL THEN ok:=ok AND EXISTS(SELECT 1 FROM "ReworkAuthorization" WHERE id=NEW."reworkId" AND "batchId"=NEW."batchId"); END IF;
 WHEN 'QCResult' THEN
  SELECT a.scope=c.scope AND a."batchId" IS NOT DISTINCT FROM c."batchId" AND a."stageId" IS NOT DISTINCT FROM c."stageId" AND a."rawLotId" IS NOT DISTINCT FROM c."rawLotId" AND
   ((c.kind='QUANTITATIVE' AND NEW."qualitativeValue" IS NULL AND (NEW.outcome='PENDING' OR NEW."numericValue" IS NOT NULL)) OR
    (c.kind='QUALITATIVE' AND NEW."numericValue" IS NULL AND (NEW.outcome='PENDING' OR NEW."qualitativeValue" IS NOT NULL)))
  INTO ok FROM "QCAttempt" a,"FrozenQCCheck" c WHERE a.id=NEW."attemptId" AND c.id=NEW."checkId";
 WHEN 'QARelease' THEN
  SELECT q.scope='FINAL' AND q."productId"=i."productId" INTO ok FROM "QCSpecification" q,"ProductionBatch" b JOIN "OrderItem" i ON i.id=b."orderItemId" WHERE q.id=NEW."specificationId" AND b.id=NEW."batchId";
 WHEN 'FinishedGoodsLot' THEN
  SELECT r."batchId"=NEW."batchId" AND r.decision='APPROVE' AND b."unitId"=NEW."unitId" INTO ok FROM "QARelease" r,"ProductionBatch" b WHERE r.id=NEW."releaseId" AND b.id=NEW."batchId";
 WHEN 'ShipmentItem' THEN
  SELECT i."orderId"=s."orderId" AND b."orderItemId"=i.id AND l."unitId"=NEW."unitId" AND i."unitId"=NEW."unitId" INTO ok
  FROM "Shipment" s,"OrderItem" i,"PreDeliveryReceipt" r JOIN "PreDeliveryTransfer" t ON t.id=r."transferId" JOIN "FinishedGoodsLot" l ON l.id=t."lotId" JOIN "ProductionBatch" b ON b.id=l."batchId"
  WHERE s.id=NEW."shipmentId" AND i.id=NEW."orderItemId" AND r.id=NEW."receiptId";
 WHEN 'FinishedStockMovement' THEN
  ok:=true;
  IF NEW."receiptId" IS NOT NULL THEN ok:=EXISTS(SELECT 1 FROM "PreDeliveryReceipt" r JOIN "PreDeliveryTransfer" t ON t.id=r."transferId" WHERE r.id=NEW."receiptId" AND t."lotId"=NEW."lotId"); END IF;
  IF NEW."shipmentItemId" IS NOT NULL THEN ok:=ok AND EXISTS(SELECT 1 FROM "ShipmentItem" i JOIN "PreDeliveryReceipt" r ON r.id=i."receiptId" JOIN "PreDeliveryTransfer" t ON t.id=r."transferId" WHERE i.id=NEW."shipmentItemId" AND t."lotId"=NEW."lotId"); END IF;
 ELSE RAISE EXCEPTION 'Unsupported traceability table';
 END CASE;
 IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Inconsistent % traceability',TG_TABLE_NAME USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['SalesOrder','ProductionBatch','BatchStage','StageDefinition','MaterialRequestLine','RawMaterialLot','StockReservation','FrozenQCCheck','QCAttempt','QCResult','QARelease','FinishedGoodsLot','ShipmentItem','FinishedStockMovement','RawStockMovement','ReworkAuthorization','PurchaseRequestLine','GoodsReceiptLine','BudgetApproval'] LOOP
 EXECUTE format('CREATE TRIGGER check_traceability BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION check_traceability()',t);
 END LOOP;
END $$;
CREATE TRIGGER stable_bom_identity BEFORE UPDATE OR DELETE ON "BomRevision" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','productId','revision','unitId');
CREATE TRIGGER stable_template_identity BEFORE UPDATE OR DELETE ON "ProductionTemplateVersion" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','productId','version');
CREATE TRIGGER stable_specification_identity BEFORE UPDATE OR DELETE ON "QCSpecification" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','productId','materialId','scope','version');
CREATE TRIGGER stable_source_check BEFORE UPDATE OR DELETE ON "QCCheckDefinition" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','specificationId');
CREATE TRIGGER stable_source_stage BEFORE UPDATE OR DELETE ON "StageDefinition" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','templateId','qcSpecificationId');
CREATE TRIGGER stable_bom_line BEFORE UPDATE OR DELETE ON "BomLine" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','bomId','materialId','unitId');
CREATE TRIGGER stable_material_request BEFORE UPDATE OR DELETE ON "MaterialRequest" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','orderId');
CREATE TRIGGER stable_material_line BEFORE UPDATE OR DELETE ON "MaterialRequestLine" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','requestId','orderItemId','bomId','materialId','unitId');
CREATE TRIGGER stable_purchase_line BEFORE UPDATE OR DELETE ON "PurchaseRequestLine" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','requestId','materialRequestLineId','materialId','unitId');
CREATE TRIGGER stable_reservation BEFORE UPDATE OR DELETE ON "StockReservation" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','lotId','requestLineId','batchId','quantity');
COMMIT;
