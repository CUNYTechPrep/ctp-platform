-- AlterTable
ALTER TABLE "badges" ADD COLUMN     "levelAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "team_badges" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "badge" TEXT NOT NULL,
    "week" INTEGER NOT NULL,
    "earnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_badges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "team_badges_teamId_badge_week_key" ON "team_badges"("teamId", "badge", "week");

-- AddForeignKey
ALTER TABLE "team_badges" ADD CONSTRAINT "team_badges_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
