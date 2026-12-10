-- CreateTable
CREATE TABLE "TimeEntry" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "durationSeconds" INTEGER,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TimeEntry_taskId_startedAt_idx" ON "TimeEntry"("taskId", "startedAt");

-- CreateIndex
CREATE INDEX "TimeEntry_userId_endedAt_idx" ON "TimeEntry"("userId", "endedAt");

-- AddForeignKey
ALTER TABLE "TimeEntry"
ADD CONSTRAINT "TimeEntry_taskId_fkey"
FOREIGN KEY ("taskId") REFERENCES "Task"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry"
ADD CONSTRAINT "TimeEntry_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- Integrity rules Prisma cannot express. The API validates the same rules;
-- these are the last line of defence against bad or concurrent writes.
-- A running timer has neither an end nor a duration; a finished entry has both.
ALTER TABLE "TimeEntry"
ADD CONSTRAINT "TimeEntry_end_and_duration_check"
CHECK (("endedAt" IS NULL) = ("durationSeconds" IS NULL));

ALTER TABLE "TimeEntry"
ADD CONSTRAINT "TimeEntry_end_after_start_check"
CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt");

-- Durations are whole seconds, never negative, at most 24 hours per entry.
ALTER TABLE "TimeEntry"
ADD CONSTRAINT "TimeEntry_duration_range_check"
CHECK ("durationSeconds" IS NULL OR "durationSeconds" BETWEEN 0 AND 86400);

-- A user's entries may not overlap in time. A running timer counts as
-- open-ended, so this also limits each user to one running timer.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "TimeEntry"
ADD CONSTRAINT "TimeEntry_no_overlap"
EXCLUDE USING gist (
    "userId" WITH =,
    tsrange("startedAt", COALESCE("endedAt", 'infinity'::timestamp), '[)') WITH &&
);
