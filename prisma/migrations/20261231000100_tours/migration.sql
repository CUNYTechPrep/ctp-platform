-- CreateEnum
CREATE TYPE "TourName" AS ENUM ('PLATFORM');

-- AlterEnum
ALTER TYPE "HomeworkKind" ADD VALUE 'TOUR';

-- AlterTable
ALTER TABLE "homework_items" ADD COLUMN     "tour" "TourName";

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "steps" TEXT[] DEFAULT ARRAY[]::TEXT[];

