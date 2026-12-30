-- AlterTable
ALTER TABLE "teams" ADD COLUMN     "brainstorms" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "brainstorm_asks" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "tokensIn" INTEGER NOT NULL DEFAULT 0,
    "tokensOut" INTEGER NOT NULL DEFAULT 0,
    "tokensCached" INTEGER,
    "tokensStored" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "brainstorm_asks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "brainstorm_asks_teamId_createdAt_idx" ON "brainstorm_asks"("teamId", "createdAt");

-- AddForeignKey
ALTER TABLE "brainstorm_asks" ADD CONSTRAINT "brainstorm_asks_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

