-- AlterTable
ALTER TABLE "github_issues" ADD COLUMN     "draft" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "openedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "github_repos" ADD COLUMN     "private" BOOLEAN;

-- CreateTable
CREATE TABLE "github_comments" (
    "id" TEXT NOT NULL,
    "repoId" TEXT NOT NULL,
    "pull" INTEGER NOT NULL,
    "authorId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "github_comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "github_comments_repoId_authorId_idx" ON "github_comments"("repoId", "authorId");

-- AddForeignKey
ALTER TABLE "github_comments" ADD CONSTRAINT "github_comments_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "github_repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

