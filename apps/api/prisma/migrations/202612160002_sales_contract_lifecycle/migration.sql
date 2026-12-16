CREATE TYPE "ContractStatus" AS ENUM ('DRAFT','SENT_FOR_SIGNATURE','SIGNED','ACTIVE','AMENDED','EXPIRED','TERMINATED');

ALTER TABLE "ContractReference"
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "status" "ContractStatus" NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN "effectiveAt" TIMESTAMPTZ(6),
  ADD COLUMN "expiresAt" TIMESTAMPTZ(6),
  ADD COLUMN "signedAt" TIMESTAMPTZ(6),
  ADD COLUMN "signedDocumentUrl" TEXT,
  ADD COLUMN "parties" JSONB,
  ADD COLUMN "totalCommitment" DECIMAL(24,6),
  ADD COLUMN "currency" CHAR(3),
  ADD COLUMN "paymentSchedule" JSONB,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;

UPDATE "ContractReference"
SET "status" = 'SIGNED',
    "signedAt" = "approvedAt",
    "version" = 1
WHERE "approvedAt" IS NOT NULL
  AND "approvedById" IS NOT NULL
  AND length(trim(coalesce("approvalEvidence",''))) > 0;

CREATE UNIQUE INDEX "ContractReference_idempotencyKey_key"
  ON "ContractReference"("idempotencyKey");

ALTER TABLE "Quotation"
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "parentQuotationId" UUID,
  ADD COLUMN "contractId" UUID;

ALTER TABLE "Quotation"
  ADD CONSTRAINT "Quotation_parentQuotationId_fkey"
  FOREIGN KEY ("parentQuotationId") REFERENCES "Quotation"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TABLE "QuotationRevision" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "quotationId" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "snapshot" JSONB NOT NULL,
  "reason" TEXT NOT NULL,
  "actorId" UUID NOT NULL,
  CONSTRAINT "QuotationRevision_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "QuotationRevision_quotationId_fkey"
    FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "QuotationRevision_idempotencyKey_key" ON "QuotationRevision"("idempotencyKey");
CREATE UNIQUE INDEX "QuotationRevision_quotationId_version_key" ON "QuotationRevision"("quotationId","version");
CREATE INDEX "QuotationRevision_quotationId_createdAt_idx" ON "QuotationRevision"("quotationId","createdAt");

CREATE TABLE "SalesNegotiation" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "quotationId" UUID NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "outcome" TEXT NOT NULL,
  "nextFollowUpAt" TIMESTAMPTZ(6),
  "actorId" UUID NOT NULL,
  CONSTRAINT "SalesNegotiation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SalesNegotiation_quotationId_fkey"
    FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "SalesNegotiation_idempotencyKey_key" ON "SalesNegotiation"("idempotencyKey");
CREATE INDEX "SalesNegotiation_quotationId_createdAt_idx" ON "SalesNegotiation"("quotationId","createdAt");

CREATE TABLE "ContractAmendment" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "contractId" UUID NOT NULL,
  "amendmentNumber" INTEGER NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "changes" JSONB NOT NULL,
  "reason" TEXT NOT NULL,
  "actorId" UUID NOT NULL,
  "approvedById" UUID,
  "approvedAt" TIMESTAMPTZ(6),
  "effectiveAt" TIMESTAMPTZ(6),
  CONSTRAINT "ContractAmendment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ContractAmendment_contractId_fkey"
    FOREIGN KEY ("contractId") REFERENCES "ContractReference"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "ContractAmendment_idempotencyKey_key" ON "ContractAmendment"("idempotencyKey");
CREATE UNIQUE INDEX "ContractAmendment_contractId_amendmentNumber_key" ON "ContractAmendment"("contractId","amendmentNumber");
CREATE INDEX "ContractAmendment_contractId_createdAt_idx" ON "ContractAmendment"("contractId","createdAt");
