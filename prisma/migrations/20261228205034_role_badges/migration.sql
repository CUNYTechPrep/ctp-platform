-- AlterTable
ALTER TABLE "github_issues" ADD COLUMN     "mergeSha" TEXT;

-- AlterTable
ALTER TABLE "team_roles" ADD COLUMN     "earnedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "github_builds" (
    "id" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "repoId" TEXT NOT NULL,
    "workflow" TEXT NOT NULL,
    "sha" TEXT NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "scan" BOOLEAN NOT NULL,
    "endedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "github_builds_pkey" PRIMARY KEY ("id","attempt")
);

-- CreateTable
CREATE TABLE "github_alerts" (
    "repoId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "changedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "github_alerts_pkey" PRIMARY KEY ("repoId","kind","number")
);

-- CreateIndex
CREATE INDEX "github_builds_repoId_endedAt_idx" ON "github_builds"("repoId", "endedAt");

-- AddForeignKey
ALTER TABLE "github_builds" ADD CONSTRAINT "github_builds_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "github_repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "github_alerts" ADD CONSTRAINT "github_alerts_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "github_repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
