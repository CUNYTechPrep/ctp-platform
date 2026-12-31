-- AlterTable
ALTER TABLE "teams" ADD COLUMN     "choiceId" TEXT,
ADD COLUMN     "formSaved" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pitchId" TEXT;

-- AlterTable
ALTER TABLE "project_choices" ADD COLUMN     "repoLabels" TEXT[],
ADD COLUMN     "repoUrl" TEXT;

-- CreateTable
CREATE TABLE "project_choice_partners" (
    "choiceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_choice_partners_pkey" PRIMARY KEY ("choiceId","userId")
);

-- CreateIndex
CREATE INDEX "project_choice_partners_userId_cohortId_idx" ON "project_choice_partners"("userId", "cohortId");

-- CreateIndex
CREATE INDEX "teams_pitchId_idx" ON "teams"("pitchId");

-- CreateIndex
CREATE INDEX "teams_choiceId_idx" ON "teams"("choiceId");

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_pitchId_fkey" FOREIGN KEY ("pitchId") REFERENCES "project_pitches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_choiceId_fkey" FOREIGN KEY ("choiceId") REFERENCES "project_choices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_choice_partners" ADD CONSTRAINT "project_choice_partners_choiceId_fkey" FOREIGN KEY ("choiceId") REFERENCES "project_choices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_choice_partners" ADD CONSTRAINT "project_choice_partners_userId_cohortId_fkey" FOREIGN KEY ("userId", "cohortId") REFERENCES "partner_cohorts"("userId", "cohortId") ON DELETE CASCADE ON UPDATE CASCADE;
