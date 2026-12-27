-- CreateTable
CREATE TABLE "team_partners" (
    "teamId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_partners_pkey" PRIMARY KEY ("teamId","userId")
);

-- CreateIndex
CREATE INDEX "team_partners_userId_cohortId_idx" ON "team_partners"("userId", "cohortId");

-- CreateIndex
CREATE UNIQUE INDEX "teams_id_cohortId_key" ON "teams"("id", "cohortId");

-- AddForeignKey
ALTER TABLE "team_partners" ADD CONSTRAINT "team_partners_teamId_cohortId_fkey" FOREIGN KEY ("teamId", "cohortId") REFERENCES "teams"("id", "cohortId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_partners" ADD CONSTRAINT "team_partners_userId_cohortId_fkey" FOREIGN KEY ("userId", "cohortId") REFERENCES "partner_cohorts"("userId", "cohortId") ON DELETE CASCADE ON UPDATE CASCADE;

