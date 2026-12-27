-- CreateTable
CREATE TABLE "homework_solutions" (
    "versionId" TEXT NOT NULL,
    "typescript" TEXT,
    "python" TEXT,
    "notes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "homework_solutions_pkey" PRIMARY KEY ("versionId")
);

-- AddForeignKey
ALTER TABLE "homework_solutions" ADD CONSTRAINT "homework_solutions_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "homework_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
