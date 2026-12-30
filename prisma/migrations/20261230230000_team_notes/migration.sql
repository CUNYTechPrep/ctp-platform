-- CreateTable
CREATE TABLE "team_notes" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "week" INTEGER NOT NULL,
    "authorId" TEXT,
    "worry" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "followUp" TEXT NOT NULL DEFAULT '',
    "followedUpAt" TIMESTAMP(3),
    "followedUpById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "writtenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "team_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "team_notes_authorId_idx" ON "team_notes"("authorId");

-- CreateIndex
CREATE INDEX "team_notes_followedUpById_idx" ON "team_notes"("followedUpById");

-- CreateIndex
CREATE UNIQUE INDEX "team_notes_teamId_week_authorId_key" ON "team_notes"("teamId", "week", "authorId");

-- AddForeignKey
ALTER TABLE "team_notes" ADD CONSTRAINT "team_notes_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_notes" ADD CONSTRAINT "team_notes_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_notes" ADD CONSTRAINT "team_notes_followedUpById_fkey" FOREIGN KEY ("followedUpById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "team_notes" ADD CONSTRAINT "team_notes_worry_check" CHECK ("worry" BETWEEN 1 AND 5);
