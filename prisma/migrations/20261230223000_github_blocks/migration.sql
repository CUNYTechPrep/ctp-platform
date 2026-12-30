-- CreateTable
CREATE TABLE "github_blocks" (
    "repoId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "byRepoId" TEXT NOT NULL,
    "byNumber" INTEGER NOT NULL,

    CONSTRAINT "github_blocks_pkey" PRIMARY KEY ("repoId","number","byRepoId","byNumber")
);

-- CreateIndex
CREATE INDEX "github_blocks_byRepoId_idx" ON "github_blocks"("byRepoId");

-- AddForeignKey
ALTER TABLE "github_blocks" ADD CONSTRAINT "github_blocks_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "github_repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "github_blocks" ADD CONSTRAINT "github_blocks_byRepoId_fkey" FOREIGN KEY ("byRepoId") REFERENCES "github_repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

