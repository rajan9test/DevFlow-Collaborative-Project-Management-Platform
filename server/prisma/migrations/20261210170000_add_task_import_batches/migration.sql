CREATE TABLE "TaskImportBatch" (
  "id" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "importedCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TaskImportBatch_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TaskImportBatch_idempotencyKey_key" ON "TaskImportBatch"("idempotencyKey");
CREATE INDEX "TaskImportBatch_projectId_createdAt_idx" ON "TaskImportBatch"("projectId", "createdAt");
CREATE INDEX "TaskImportBatch_userId_createdAt_idx" ON "TaskImportBatch"("userId", "createdAt");
ALTER TABLE "TaskImportBatch" ADD CONSTRAINT "TaskImportBatch_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskImportBatch" ADD CONSTRAINT "TaskImportBatch_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
