-- AlterTable
ALTER TABLE "teams" ADD COLUMN     "sharedId" TEXT;

-- CreateTable
CREATE TABLE "shared_projects" (
    "id" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "semesterId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_projects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shared_projects_cohortId_idx" ON "shared_projects"("cohortId");

-- CreateIndex
CREATE UNIQUE INDEX "shared_projects_semesterId_name_key" ON "shared_projects"("semesterId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "shared_projects_id_semesterId_key" ON "shared_projects"("id", "semesterId");

-- CreateIndex
CREATE INDEX "teams_sharedId_idx" ON "teams"("sharedId");

-- AddForeignKey
ALTER TABLE "shared_projects" ADD CONSTRAINT "shared_projects_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_projects" ADD CONSTRAINT "shared_projects_semesterId_cohortId_fkey" FOREIGN KEY ("semesterId", "cohortId") REFERENCES "semesters"("id", "cohortId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_sharedId_semesterId_fkey" FOREIGN KEY ("sharedId", "semesterId") REFERENCES "shared_projects"("id", "semesterId") ON DELETE NO ACTION ON UPDATE CASCADE;

