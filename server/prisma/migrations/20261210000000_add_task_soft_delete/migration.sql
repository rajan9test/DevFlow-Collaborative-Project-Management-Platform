-- Add soft-delete metadata to tasks. Existing task rows remain intact.
ALTER TABLE "Task"
  ADD COLUMN "deletedAt" TIMESTAMP(3),
  ADD COLUMN "deletedById" TEXT;

CREATE INDEX "Task_projectId_deletedAt_idx"
  ON "Task"("projectId", "deletedAt");

CREATE INDEX "Task_deletedAt_idx"
  ON "Task"("deletedAt");

ALTER TABLE "Task"
  ADD CONSTRAINT "Task_deletedById_fkey"
  FOREIGN KEY ("deletedById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
