-- AlterTable
ALTER TABLE "github_issues" ADD COLUMN     "leftWeeks" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- CreateTable
CREATE TABLE "board_publishes" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "sprint" INTEGER NOT NULL,
    "repoId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3),
    "beatAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "waitUntil" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "board_publishes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "board_publishes_teamId_createdAt_idx" ON "board_publishes"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "board_publishes_repoId_startedAt_idx" ON "board_publishes"("repoId", "startedAt");

-- CreateIndex
CREATE INDEX "board_publishes_endsAt_idx" ON "board_publishes"("endsAt");

-- AddForeignKey
ALTER TABLE "board_publishes" ADD CONSTRAINT "board_publishes_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

