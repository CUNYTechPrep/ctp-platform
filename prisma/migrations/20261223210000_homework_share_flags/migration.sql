-- CreateTable
CREATE TABLE "share_flags" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "flaggedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "share_flags_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "share_flags_submissionId_key" ON "share_flags"("submissionId");

-- CreateIndex
CREATE INDEX "share_flags_flaggedById_idx" ON "share_flags"("flaggedById");

-- AddForeignKey
ALTER TABLE "share_flags" ADD CONSTRAINT "share_flags_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "share_flags" ADD CONSTRAINT "share_flags_flaggedById_fkey" FOREIGN KEY ("flaggedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

