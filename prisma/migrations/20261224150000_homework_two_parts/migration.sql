-- AlterEnum
ALTER TYPE "HomeworkKind" ADD VALUE 'REPO';

-- AlterTable
ALTER TABLE "section_members" ADD COLUMN     "interviewPrep" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "homework_items" ADD COLUMN     "interviewPrep" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "opensAfterId" TEXT;

-- CreateIndex
CREATE INDEX "homework_items_opensAfterId_idx" ON "homework_items"("opensAfterId");

-- AddForeignKey
ALTER TABLE "homework_items" ADD CONSTRAINT "homework_items_opensAfterId_fkey" FOREIGN KEY ("opensAfterId") REFERENCES "homework_items"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
