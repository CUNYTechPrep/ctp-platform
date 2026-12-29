-- CreateTable
CREATE TABLE "standup_notes" (
    "teamId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "week" INTEGER NOT NULL,
    "own" BOOLEAN NOT NULL,
    "did" TEXT NOT NULL DEFAULT '',
    "next" TEXT NOT NULL DEFAULT '',
    "inTheWay" TEXT NOT NULL DEFAULT '',
    "writtenById" TEXT,
    "writtenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "standup_notes_pkey" PRIMARY KEY ("teamId","userId","week","own")
);

-- CreateIndex
CREATE INDEX "standup_notes_userId_idx" ON "standup_notes"("userId");

-- CreateIndex
CREATE INDEX "standup_notes_writtenById_idx" ON "standup_notes"("writtenById");

-- AddForeignKey
ALTER TABLE "standup_notes" ADD CONSTRAINT "standup_notes_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "standup_notes" ADD CONSTRAINT "standup_notes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "standup_notes" ADD CONSTRAINT "standup_notes_writtenById_fkey" FOREIGN KEY ("writtenById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

