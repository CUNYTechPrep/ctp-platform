-- AlterEnum
ALTER TYPE "PublishWay" ADD VALUE 'TAKE';

-- CreateTable
CREATE TABLE "issue_takes" (
    "id" TEXT NOT NULL,
    "repoId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "teamId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "issue_takes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "issue_takes_teamId_idx" ON "issue_takes"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "issue_takes_repoId_number_key" ON "issue_takes"("repoId", "number");

-- AddForeignKey
ALTER TABLE "issue_takes" ADD CONSTRAINT "issue_takes_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
