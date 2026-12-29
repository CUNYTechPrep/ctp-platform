-- AlterTable
ALTER TABLE "teams" ADD COLUMN     "repoLabels" TEXT[];

-- CreateTable
CREATE TABLE "github_repos" (
    "id" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "github_repos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "github_milestones" (
    "repoId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "week" INTEGER,
    "issues" INTEGER NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "github_milestones_pkey" PRIMARY KEY ("repoId","number")
);

-- CreateTable
CREATE TABLE "github_issues" (
    "repoId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "pull" BOOLEAN NOT NULL,
    "title" TEXT NOT NULL,
    "labels" TEXT[],
    "milestone" INTEGER,
    "assigneeIds" TEXT[],
    "closedAt" TIMESTAMP(3),
    "notPlanned" BOOLEAN NOT NULL DEFAULT false,
    "changedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "github_issues_pkey" PRIMARY KEY ("repoId","number")
);

-- CreateTable
CREATE TABLE "github_reviews" (
    "id" TEXT NOT NULL,
    "repoId" TEXT NOT NULL,
    "pull" INTEGER NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "github_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "github_repos_fullName_key" ON "github_repos"("fullName");

-- CreateIndex
CREATE INDEX "github_repos_installationId_idx" ON "github_repos"("installationId");

-- CreateIndex
CREATE INDEX "github_reviews_repoId_reviewerId_idx" ON "github_reviews"("repoId", "reviewerId");

-- AddForeignKey
ALTER TABLE "github_milestones" ADD CONSTRAINT "github_milestones_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "github_repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "github_issues" ADD CONSTRAINT "github_issues_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "github_repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "github_reviews" ADD CONSTRAINT "github_reviews_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "github_repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

