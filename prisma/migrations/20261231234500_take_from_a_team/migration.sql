-- DropIndex
DROP INDEX "issue_takes_repoId_number_key";

-- AlterTable
ALTER TABLE "issue_takes" ADD COLUMN     "endsAt" TIMESTAMP(3),
ADD COLUMN     "fromId" TEXT,
ADD COLUMN     "settledAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "issue_takes_repoId_number_idx" ON "issue_takes"("repoId", "number");

-- CreateIndex
CREATE INDEX "issue_takes_fromId_idx" ON "issue_takes"("fromId");

-- AddForeignKey
ALTER TABLE "issue_takes" ADD CONSTRAINT "issue_takes_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One team at a time takes an issue. Prisma's schema can't say this.
CREATE UNIQUE INDEX "issue_takes_one_open" ON "issue_takes"("repoId", "number") WHERE "settledAt" IS NULL;
