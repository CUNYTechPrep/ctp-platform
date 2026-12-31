-- AlterTable
ALTER TABLE "evidence_feedback" DROP CONSTRAINT "evidence_feedback_pkey",
ADD COLUMN     "claim" JSONB,
ADD COLUMN     "notYet" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "resentAt" TIMESTAMP(3),
ADD CONSTRAINT "evidence_feedback_pkey" PRIMARY KEY ("submissionId", "part", "at");

-- Hand-added (Prisma cannot express CHECK): an answer is one or the other.
ALTER TABLE "evidence_feedback" ADD CONSTRAINT "evidence_feedback_one_answer" CHECK (NOT ("accepted" AND "notYet"));
