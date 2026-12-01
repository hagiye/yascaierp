BEGIN;

-- CreateTable
CREATE TABLE "AccountingSettings" (
    "id" TEXT NOT NULL DEFAULT 'primary',
    "currency" CHAR(3) NOT NULL,
    "precision" INTEGER NOT NULL,
    "companyName" TEXT NOT NULL,
    "lockedThrough" TEXT,

    CONSTRAINT "AccountingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerAccount" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,

    CONSTRAINT "LedgerAccount_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "AccountingDocument" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "customerId" UUID,
    "supplierId" UUID,
    "orderId" UUID,
    "purchaseId" UUID,
    "externalReference" TEXT,
    "date" TEXT NOT NULL,
    "dueDate" TEXT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "total" DECIMAL(24,6) NOT NULL,
    "lines" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountingDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "reversalOf" UUID,
    "reason" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerLine" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "entryId" UUID NOT NULL,
    "accountCode" TEXT NOT NULL,
    "debit" DECIMAL(24,6) NOT NULL,
    "credit" DECIMAL(24,6) NOT NULL,

    CONSTRAINT "LedgerLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountingPayment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference" TEXT NOT NULL,
    "documentId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "amount" DECIMAL(24,6) NOT NULL,
    "bankAccount" TEXT NOT NULL,

    CONSTRAINT "AccountingPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountingBankLine" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference" TEXT NOT NULL,
    "bankAccount" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "amount" DECIMAL(24,6) NOT NULL,
    "description" TEXT NOT NULL,
    "paymentId" UUID,

    CONSTRAINT "AccountingBankLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountingCommand" (
    "key" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "result" JSONB NOT NULL,

    CONSTRAINT "AccountingCommand_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccountingDocument_reference_key" ON "AccountingDocument"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "AccountingDocument_supplierId_externalReference_key" ON "AccountingDocument"("supplierId", "externalReference");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerEntry_reference_key" ON "LedgerEntry"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerEntry_reversalOf_key" ON "LedgerEntry"("reversalOf");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerEntry_sourceType_sourceId_key" ON "LedgerEntry"("sourceType", "sourceId");

-- CreateIndex
CREATE INDEX "LedgerLine_accountCode_idx" ON "LedgerLine"("accountCode");

-- CreateIndex
CREATE UNIQUE INDEX "AccountingPayment_reference_key" ON "AccountingPayment"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "AccountingBankLine_reference_key" ON "AccountingBankLine"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "AccountingBankLine_paymentId_key" ON "AccountingBankLine"("paymentId");

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "PurchaseRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerLine" ADD CONSTRAINT "LedgerLine_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "LedgerEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerLine" ADD CONSTRAINT "LedgerLine_accountCode_fkey" FOREIGN KEY ("accountCode") REFERENCES "LedgerAccount"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountingPayment" ADD CONSTRAINT "AccountingPayment_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "AccountingDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountingBankLine" ADD CONSTRAINT "AccountingBankLine_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "AccountingPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ledger history is append-only. Entry and lines must be created together.
CREATE FUNCTION accounting_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Accounting history is immutable' USING ERRCODE='23514'; END $$;
CREATE TRIGGER ledger_entry_immutable BEFORE UPDATE OR DELETE ON "LedgerEntry" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE TRIGGER ledger_line_immutable BEFORE UPDATE OR DELETE ON "LedgerLine" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE TRIGGER accounting_payment_immutable BEFORE UPDATE OR DELETE ON "AccountingPayment" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE TRIGGER accounting_command_immutable BEFORE UPDATE OR DELETE ON "AccountingCommand" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE TRIGGER ledger_account_immutable BEFORE UPDATE OR DELETE ON "LedgerAccount" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE FUNCTION accounting_line_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM "LedgerEntry" WHERE id=NEW."entryId" AND xmin::text=pg_current_xact_id()::text) THEN
 RAISE EXCEPTION 'Cannot append lines to an existing entry' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER ledger_line_insert BEFORE INSERT ON "LedgerLine" FOR EACH ROW EXECUTE FUNCTION accounting_line_insert();
CREATE FUNCTION accounting_balance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d numeric; c numeric; n integer;
BEGIN
 SELECT sum(debit),sum(credit),count(*) INTO d,c,n FROM "LedgerLine" WHERE "entryId"=NEW.id;
 IF n<2 OR d IS NULL OR d<=0 OR d<>c THEN RAISE EXCEPTION 'Unbalanced journal entry' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ledger_balanced AFTER INSERT ON "LedgerEntry" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION accounting_balance();
ALTER TABLE "LedgerLine" ADD CONSTRAINT ledger_amount CHECK (debit::text NOT IN ('NaN','Infinity','-Infinity') AND credit::text NOT IN ('NaN','Infinity','-Infinity') AND debit>=0 AND credit>=0 AND ((debit>0 AND credit=0) OR (credit>0 AND debit=0)));
ALTER TABLE "AccountingDocument" ADD CONSTRAINT document_amount CHECK (total>0 AND total::text NOT IN ('NaN','Infinity','-Infinity'));
ALTER TABLE "AccountingDocument" ADD CONSTRAINT document_party CHECK ((kind='INVOICE' AND "customerId" IS NOT NULL AND "supplierId" IS NULL AND "purchaseId" IS NULL) OR (kind='BILL' AND "supplierId" IS NOT NULL AND "customerId" IS NULL AND "orderId" IS NULL AND "externalReference" IS NOT NULL));
ALTER TABLE "AccountingDocument" ADD CONSTRAINT document_status CHECK (status IN ('DRAFT','POSTED','REVERSED','CANCELLED'));
ALTER TABLE "AccountingPayment" ADD CONSTRAINT payment_amount CHECK (amount>0 AND amount::text NOT IN ('NaN','Infinity','-Infinity'));
ALTER TABLE "AccountingBankLine" ADD CONSTRAINT bank_amount CHECK (amount<>0 AND amount::text NOT IN ('NaN','Infinity','-Infinity'));
ALTER TABLE "AccountingSettings" ADD CONSTRAINT currency_precision CHECK (precision BETWEEN 0 AND 6);
ALTER TABLE "LedgerAccount" ADD CONSTRAINT account_kind CHECK (kind IN ('RECEIVABLE','PAYABLE','BANK','CLEARING','REVENUE','EXPENSE','TAX','ASSET','LIABILITY','EQUITY'));
CREATE FUNCTION accounting_document_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Preserve accounting documents' USING ERRCODE='23514'; END IF;
 IF OLD.status<>'DRAFT' AND (OLD.status<>'POSTED' OR NEW.status<>'REVERSED' OR (to_jsonb(OLD)-'status')<>(to_jsonb(NEW)-'status')) THEN
 RAISE EXCEPTION 'Posted documents are immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER accounting_document_guard BEFORE UPDATE OR DELETE ON "AccountingDocument" FOR EACH ROW EXECUTE FUNCTION accounting_document_guard();
CREATE FUNCTION accounting_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Preserve accounting configuration' USING ERRCODE='23514'; END IF;
 IF (to_jsonb(OLD)-'lockedThrough')<>(to_jsonb(NEW)-'lockedThrough') OR NEW."lockedThrough" IS NULL OR (OLD."lockedThrough" IS NOT NULL AND NEW."lockedThrough"<=OLD."lockedThrough") THEN
 RAISE EXCEPTION 'Currency is immutable and locks only advance' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER accounting_settings_guard BEFORE UPDATE OR DELETE ON "AccountingSettings" FOR EACH ROW EXECUTE FUNCTION accounting_settings_guard();
CREATE FUNCTION accounting_bank_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Preserve bank statement evidence' USING ERRCODE='23514'; END IF;
 IF OLD."paymentId" IS NOT NULL OR NEW."paymentId" IS NULL OR (to_jsonb(OLD)-'paymentId')<>(to_jsonb(NEW)-'paymentId') THEN
 RAISE EXCEPTION 'Only matching an unmatched bank line is permitted' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER accounting_bank_guard BEFORE UPDATE OR DELETE ON "AccountingBankLine" FOR EACH ROW EXECUTE FUNCTION accounting_bank_guard();

ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_reversalOf_fkey" FOREIGN KEY ("reversalOf") REFERENCES "LedgerEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
