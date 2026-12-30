-- CreateTable
CREATE TABLE "sprint_boards" (
    "teamId" TEXT NOT NULL,
    "sprint" INTEGER NOT NULL,
    "board" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "reviewed" INTEGER NOT NULL DEFAULT 0,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sprint_boards_pkey" PRIMARY KEY ("teamId","sprint")
);

-- CreateIndex
CREATE INDEX "sprint_boards_endsAt_idx" ON "sprint_boards"("endsAt");

-- AddForeignKey
ALTER TABLE "sprint_boards" ADD CONSTRAINT "sprint_boards_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

