ALTER TABLE "QARelease" ADD COLUMN "expiresOn" date;
ALTER TABLE "Customer" ADD COLUMN "minimumRemainingDays" integer NOT NULL DEFAULT 0;
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_shelf_life_nonnegative" CHECK ("minimumRemainingDays" BETWEEN 0 AND 36500);
-- Existing releases retain unknown expiry and are blocked from dispatch; never invent dates.
ALTER TABLE "QARelease" ADD CONSTRAINT "QARelease_valid_expiry"
CHECK (decision <> 'APPROVE' OR ("expiresOn" IS NOT NULL AND "expiresOn" > ("createdAt" AT TIME ZONE 'Africa/Nairobi')::date)) NOT VALID;
