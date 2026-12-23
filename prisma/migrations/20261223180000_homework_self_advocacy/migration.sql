-- AlterEnum
ALTER TYPE "HomeworkKind" ADD VALUE 'ENTRY';

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "link" TEXT NOT NULL DEFAULT '';
