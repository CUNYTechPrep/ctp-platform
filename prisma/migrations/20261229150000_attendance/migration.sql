-- CreateEnum
CREATE TYPE "AttendanceState" AS ENUM ('HERE', 'LATE', 'ABSENT');

-- CreateEnum
CREATE TYPE "AttendanceExceptionKind" AS ENUM ('CAMERA', 'SPEAKING');

-- AlterTable
ALTER TABLE "class_sessions" ADD COLUMN     "confirmedAt" TIMESTAMP(3),
ADD COLUMN     "confirmedById" TEXT,
ADD COLUMN     "inPerson" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "attendance_marks" (
    "classSessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "state" "AttendanceState",
    "excused" BOOLEAN,
    "reason" TEXT NOT NULL DEFAULT '',
    "cameraOff" BOOLEAN NOT NULL DEFAULT false,
    "cameraExcused" BOOLEAN,
    "tookPart" BOOLEAN NOT NULL DEFAULT false,
    "ask" "ExcuseStatus",
    "askReason" TEXT NOT NULL DEFAULT '',
    "askedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_marks_pkey" PRIMARY KEY ("classSessionId","userId")
);

-- CreateTable
CREATE TABLE "attendance_exceptions" (
    "sectionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "AttendanceExceptionKind" NOT NULL,
    "fromWeek" INTEGER NOT NULL,
    "untilWeek" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_exceptions_pkey" PRIMARY KEY ("sectionId","userId","kind")
);

-- CreateIndex
CREATE INDEX "attendance_marks_userId_idx" ON "attendance_marks"("userId");

-- CreateIndex
CREATE INDEX "attendance_exceptions_userId_idx" ON "attendance_exceptions"("userId");

-- CreateIndex
CREATE INDEX "class_sessions_confirmedById_idx" ON "class_sessions"("confirmedById");

-- AddForeignKey
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_marks" ADD CONSTRAINT "attendance_marks_classSessionId_fkey" FOREIGN KEY ("classSessionId") REFERENCES "class_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_marks" ADD CONSTRAINT "attendance_marks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_exceptions" ADD CONSTRAINT "attendance_exceptions_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_exceptions" ADD CONSTRAINT "attendance_exceptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

