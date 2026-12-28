-- AlterEnum
ALTER TYPE "HomeworkKind" ADD VALUE 'QUESTIONS';

-- AlterTable
ALTER TABLE "homework_items" ADD COLUMN     "quiz" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "homework_versions" ADD COLUMN     "questions" JSONB;

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "replies" JSONB;

-- CreateTable
CREATE TABLE "quiz_closings" (
    "itemId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quiz_closings_pkey" PRIMARY KEY ("itemId","sectionId")
);

-- CreateTable
CREATE TABLE "homework_answer_keys" (
    "versionId" TEXT NOT NULL,
    "parts" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "homework_answer_keys_pkey" PRIMARY KEY ("versionId")
);

-- CreateIndex
CREATE INDEX "quiz_closings_sectionId_idx" ON "quiz_closings"("sectionId");

-- AddForeignKey
ALTER TABLE "quiz_closings" ADD CONSTRAINT "quiz_closings_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "homework_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_closings" ADD CONSTRAINT "quiz_closings_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homework_answer_keys" ADD CONSTRAINT "homework_answer_keys_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "homework_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
