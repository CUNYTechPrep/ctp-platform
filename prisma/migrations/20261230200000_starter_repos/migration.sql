-- CreateTable
CREATE TABLE "homework_starter_repos" (
    "versionId" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,

    CONSTRAINT "homework_starter_repos_pkey" PRIMARY KEY ("versionId")
);

-- AddForeignKey
ALTER TABLE "homework_starter_repos" ADD CONSTRAINT "homework_starter_repos_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "homework_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
