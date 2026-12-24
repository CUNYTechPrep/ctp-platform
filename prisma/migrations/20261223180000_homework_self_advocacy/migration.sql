-- AlterEnum
ALTER TYPE "HomeworkKind" ADD VALUE 'ENTRY';

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "claims" JSONB;
