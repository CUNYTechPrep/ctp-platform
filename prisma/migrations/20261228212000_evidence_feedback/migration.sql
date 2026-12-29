-- CreateTable
CREATE TABLE "evidence_feedback" (
    "submissionId" TEXT NOT NULL,
    "part" TEXT NOT NULL,
    "accepted" BOOLEAN NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "words" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "evidence_feedback_pkey" PRIMARY KEY ("submissionId","part")
);

-- AddForeignKey
ALTER TABLE "evidence_feedback" ADD CONSTRAINT "evidence_feedback_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
