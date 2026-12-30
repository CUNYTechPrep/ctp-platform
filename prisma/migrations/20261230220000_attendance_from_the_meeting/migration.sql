-- CreateEnum
CREATE TYPE "AttendanceBy" AS ENUM ('MEETING', 'HAND');

-- AlterTable
ALTER TABLE "attendance_marks" ADD COLUMN     "cameraBy" "AttendanceBy",
ADD COLUMN     "cameraShare" INTEGER,
ADD COLUMN     "partBy" "AttendanceBy",
ADD COLUMN     "stateBy" "AttendanceBy";

-- AlterTable
ALTER TABLE "sections" ADD COLUMN     "cameraShare" INTEGER NOT NULL DEFAULT 75,
ADD COLUMN     "lateAfter" INTEGER NOT NULL DEFAULT 10;

