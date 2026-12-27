-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE INDEX "audit_logs_scopes_idx" ON "audit_logs" USING GIN ("scopes");
