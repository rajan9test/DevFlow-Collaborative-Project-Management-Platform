-- Extend the existing AuditLog table from the canonical baseline; do not recreate it.
ALTER TABLE "AuditLog"
  DROP CONSTRAINT IF EXISTS "AuditLog_organizationId_fkey",
  DROP CONSTRAINT IF EXISTS "AuditLog_actorId_fkey",
  ALTER COLUMN "actorId" DROP NOT NULL,
  ADD COLUMN "entityType" TEXT NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN "entityId" TEXT;

ALTER TABLE "AuditLog"
  ADD CONSTRAINT "AuditLog_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "ArchivedAuditLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "metadata" JSONB,
    "originalCreatedAt" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArchivedAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LegalHold" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "targetAuditLogId" TEXT,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedById" TEXT,
    "releasedAt" TIMESTAMP(3),

    CONSTRAINT "LegalHold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RetentionRun" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "triggeredById" TEXT,
    "mode" TEXT NOT NULL,
    "dryRun" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "batchSize" INTEGER NOT NULL,
    "retentionDays" INTEGER NOT NULL,
    "archiveRetentionDays" INTEGER NOT NULL,
    "batchesProcessed" INTEGER NOT NULL DEFAULT 0,
    "candidatesFound" INTEGER NOT NULL DEFAULT 0,
    "archivedCount" INTEGER NOT NULL DEFAULT 0,
    "purgedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedDueToHoldCount" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "RetentionRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuditLog_organizationId_createdAt_id_idx" ON "AuditLog"("organizationId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_id_idx" ON "AuditLog"("createdAt", "id");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "ArchivedAuditLog_organizationId_archivedAt_id_idx" ON "ArchivedAuditLog"("organizationId", "archivedAt", "id");

-- CreateIndex
CREATE INDEX "ArchivedAuditLog_archivedAt_id_idx" ON "ArchivedAuditLog"("archivedAt", "id");

-- CreateIndex
CREATE INDEX "ArchivedAuditLog_organizationId_originalCreatedAt_idx" ON "ArchivedAuditLog"("organizationId", "originalCreatedAt");

-- CreateIndex
CREATE INDEX "LegalHold_organizationId_status_targetAuditLogId_idx" ON "LegalHold"("organizationId", "status", "targetAuditLogId");

-- CreateIndex
CREATE INDEX "LegalHold_targetAuditLogId_status_idx" ON "LegalHold"("targetAuditLogId", "status");

-- CreateIndex
CREATE INDEX "RetentionRun_organizationId_startedAt_idx" ON "RetentionRun"("organizationId", "startedAt");

-- CreateIndex
CREATE INDEX "RetentionRun_status_startedAt_idx" ON "RetentionRun"("status", "startedAt");
