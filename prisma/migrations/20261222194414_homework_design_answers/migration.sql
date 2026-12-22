-- CreateTable
CREATE TABLE "design_answers" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "diagram" JSONB NOT NULL,
    "explanation" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "design_answers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "design_answers_submissionId_position_key" ON "design_answers"("submissionId", "position");

-- AddForeignKey
ALTER TABLE "design_answers" ADD CONSTRAINT "design_answers_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
