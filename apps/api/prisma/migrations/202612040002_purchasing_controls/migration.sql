ALTER TABLE "PurchaseRequest"
  ADD COLUMN "acknowledgementReference" text,
  ADD COLUMN "acknowledgementReason" text,
  ADD COLUMN "acknowledgedAt" timestamptz,
  ADD COLUMN "acknowledgedById" uuid;

ALTER TABLE "PurchaseRequest"
  ADD CONSTRAINT "PurchaseRequest_acknowledgedBy_fkey"
  FOREIGN KEY ("acknowledgedById") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "AccountingDocument"
  ADD COLUMN "purchaseMatched" boolean NOT NULL DEFAULT false,
  ADD COLUMN "purchaseMatchReason" text;
