BEGIN;
-- Empty-database verification exposed defaults absent from the existing Prisma model.
-- Preserve all historical migrations and data; align defaults in a forward migration.
ALTER TABLE "ProductionPlan" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "ReportDefinition" ALTER COLUMN "updatedAt" DROP DEFAULT;
COMMIT;
