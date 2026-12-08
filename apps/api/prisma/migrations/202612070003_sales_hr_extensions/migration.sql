CREATE TYPE "QuotationStatus" AS ENUM ('DRAFT','SENT','APPROVED','REJECTED','EXPIRED','CONVERTED');
CREATE TYPE "CreditProfileStatus" AS ENUM ('DRAFT','APPROVED','SUSPENDED','EXPIRED');
CREATE TYPE "CollectionPromiseStatus" AS ENUM ('PENDING','PARTIAL','PAID','BREACHED','CANCELLED');
CREATE TYPE "PayrollRunStatus" AS ENUM ('PREVIEW','APPROVED','EXPORTED','REJECTED','CANCELLED');

CREATE TABLE "Quotation" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(6) NOT NULL,
 "idempotencyKey" TEXT NOT NULL,
 "reference" TEXT NOT NULL,
 "status" "QuotationStatus" NOT NULL DEFAULT 'DRAFT',
 "customerId" UUID NOT NULL,
 "validUntil" TEXT NOT NULL,
 "currency" CHAR(3) NOT NULL,
 "subtotal" DECIMAL(24,6) NOT NULL,
 "taxTotal" DECIMAL(24,6) NOT NULL DEFAULT 0,
 "total" DECIMAL(24,6) NOT NULL,
 "lines" JSONB NOT NULL,
 "createdById" UUID NOT NULL,
 "approvedById" UUID,
 "approvedAt" TIMESTAMPTZ(6),
 "salesOrderId" UUID,
 "reason" TEXT NOT NULL,
 CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "Quotation_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "Quotation_idempotencyKey_key" ON "Quotation"("idempotencyKey");
CREATE UNIQUE INDEX "Quotation_reference_key" ON "Quotation"("reference");
CREATE UNIQUE INDEX "Quotation_salesOrderId_key" ON "Quotation"("salesOrderId");
CREATE INDEX "Quotation_customerId_status_idx" ON "Quotation"("customerId","status");

CREATE TABLE "CustomerCreditProfile" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(6) NOT NULL,
 "idempotencyKey" TEXT NOT NULL,
 "customerId" UUID NOT NULL,
 "status" "CreditProfileStatus" NOT NULL DEFAULT 'DRAFT',
 "creditLimit" DECIMAL(24,6) NOT NULL,
 "currency" CHAR(3) NOT NULL,
 "approvedUntil" TEXT NOT NULL,
 "approvedById" UUID,
 "approvedAt" TIMESTAMPTZ(6),
 "reason" TEXT NOT NULL,
 CONSTRAINT "CustomerCreditProfile_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "CustomerCreditProfile_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "CustomerCreditProfile_idempotencyKey_key" ON "CustomerCreditProfile"("idempotencyKey");
CREATE UNIQUE INDEX "CustomerCreditProfile_customerId_key" ON "CustomerCreditProfile"("customerId");

CREATE TABLE "CollectionPromise" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(6) NOT NULL,
 "idempotencyKey" TEXT NOT NULL,
 "reference" TEXT NOT NULL,
 "documentId" UUID NOT NULL,
 "customerId" UUID NOT NULL,
 "promisedAmount" DECIMAL(24,6) NOT NULL,
 "promisedAt" TEXT NOT NULL,
 "status" "CollectionPromiseStatus" NOT NULL DEFAULT 'PENDING',
 "reason" TEXT NOT NULL,
 "actorId" UUID NOT NULL,
 "approvedById" UUID,
 "approvedAt" TIMESTAMPTZ(6),
 CONSTRAINT "CollectionPromise_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "CollectionPromise_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "AccountingDocument"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT "CollectionPromise_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "CollectionPromise_idempotencyKey_key" ON "CollectionPromise"("idempotencyKey");
CREATE UNIQUE INDEX "CollectionPromise_reference_key" ON "CollectionPromise"("reference");
CREATE INDEX "CollectionPromise_documentId_status_idx" ON "CollectionPromise"("documentId","status");
CREATE INDEX "CollectionPromise_customerId_promisedAt_idx" ON "CollectionPromise"("customerId","promisedAt");

CREATE TABLE "PayrollIntegrationRun" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(6) NOT NULL,
 "idempotencyKey" TEXT NOT NULL,
 "reference" TEXT NOT NULL,
 "month" TEXT NOT NULL,
 "status" "PayrollRunStatus" NOT NULL DEFAULT 'PREVIEW',
 "snapshot" JSONB NOT NULL,
 "snapshotHash" TEXT NOT NULL,
 "employeeCount" INTEGER NOT NULL,
 "actorId" UUID NOT NULL,
 "approvedById" UUID,
 "approvedAt" TIMESTAMPTZ(6),
 "exportedAt" TIMESTAMPTZ(6),
 "reason" TEXT NOT NULL,
 CONSTRAINT "PayrollIntegrationRun_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PayrollIntegrationRun_idempotencyKey_key" ON "PayrollIntegrationRun"("idempotencyKey");
CREATE UNIQUE INDEX "PayrollIntegrationRun_reference_key" ON "PayrollIntegrationRun"("reference");
CREATE INDEX "PayrollIntegrationRun_month_status_idx" ON "PayrollIntegrationRun"("month","status");
