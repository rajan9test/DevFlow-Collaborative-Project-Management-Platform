-- Add account lifecycle fields to existing users.
ALTER TABLE "User"
  ADD COLUMN "deactivatedAt" TIMESTAMP(3),
  ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
