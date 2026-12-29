-- AlterTable
ALTER TABLE "homework_versions" ADD COLUMN     "packages" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "homework_data_files" (
    "versionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "content" TEXT NOT NULL,

    CONSTRAINT "homework_data_files_pkey" PRIMARY KEY ("versionId","name")
);

-- AddForeignKey
ALTER TABLE "homework_data_files" ADD CONSTRAINT "homework_data_files_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "homework_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
