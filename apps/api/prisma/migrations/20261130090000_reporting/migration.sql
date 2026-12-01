CREATE TABLE "ReportDefinition" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "ownerId" UUID NOT NULL,
 "idempotencyKey" TEXT NOT NULL,
 "name" TEXT NOT NULL,
 "version" INTEGER NOT NULL DEFAULT 0,
 "query" JSONB NOT NULL,
 "enabled" BOOLEAN NOT NULL,
 "frequency" TEXT NOT NULL,
 "time" TEXT NOT NULL,
 "timezone" TEXT NOT NULL,
 "weekday" INTEGER NOT NULL,
 "dayOfMonth" INTEGER NOT NULL,
 "window" TEXT NOT NULL,
 "nextRunAt" TIMESTAMPTZ(6),
 CONSTRAINT "ReportDefinition_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "ReportDefinition_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "ReportDefinition_idempotencyKey_key" ON "ReportDefinition"("idempotencyKey");
CREATE INDEX "ReportDefinition_enabled_nextRunAt_idx" ON "ReportDefinition"("enabled","nextRunAt");
CREATE INDEX "ReportDefinition_ownerId_idx" ON "ReportDefinition"("ownerId");

CREATE TABLE "ReportRecipient" (
 "definitionId" UUID NOT NULL,
 "userId" UUID NOT NULL,
 CONSTRAINT "ReportRecipient_pkey" PRIMARY KEY ("definitionId","userId"),
 CONSTRAINT "ReportRecipient_definitionId_fkey" FOREIGN KEY ("definitionId") REFERENCES "ReportDefinition"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT "ReportRecipient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE "ReportRun" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "ownerId" UUID NOT NULL,
 "definitionId" UUID,
 "definitionVersion" INTEGER,
 "idempotencyKey" TEXT NOT NULL,
 "requestHash" TEXT NOT NULL,
 "query" JSONB NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'QUEUED',
 "scheduledFor" TIMESTAMPTZ(6),
 "completedAt" TIMESTAMPTZ(6),
 "availableAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "lockedAt" TIMESTAMPTZ(6),
 "leaseToken" UUID,
 "attempts" INTEGER NOT NULL DEFAULT 0,
 "error" TEXT,
 "snapshot" JSONB,
 "snapshotHash" TEXT,
 CONSTRAINT "ReportRun_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "ReportRun_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT "ReportRun_definitionId_fkey" FOREIGN KEY ("definitionId") REFERENCES "ReportDefinition"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "ReportRun_idempotencyKey_key" ON "ReportRun"("idempotencyKey");
CREATE UNIQUE INDEX "ReportRun_definitionId_scheduledFor_key" ON "ReportRun"("definitionId","scheduledFor");
CREATE INDEX "ReportRun_status_availableAt_idx" ON "ReportRun"("status","availableAt");
CREATE INDEX "ReportRun_ownerId_createdAt_idx" ON "ReportRun"("ownerId","createdAt");

CREATE TABLE "ReportRunRecipient" (
 "runId" UUID NOT NULL,
 "userId" UUID NOT NULL,
 CONSTRAINT "ReportRunRecipient_pkey" PRIMARY KEY ("runId","userId"),
 CONSTRAINT "ReportRunRecipient_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ReportRun"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT "ReportRunRecipient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE "ReportArtifact" (
 "id" UUID NOT NULL DEFAULT gen_random_uuid(),
 "runId" UUID NOT NULL,
 "format" TEXT NOT NULL,
 "content" BYTEA NOT NULL,
 "sha256" TEXT NOT NULL,
 "byteLength" INTEGER NOT NULL,
 CONSTRAINT "ReportArtifact_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "ReportArtifact_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ReportRun"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "ReportArtifact_runId_format_key" ON "ReportArtifact"("runId","format");
