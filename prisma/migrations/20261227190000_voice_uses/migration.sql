-- CreateEnum
CREATE TYPE "VoiceKind" AS ENUM ('REPLY', 'QUESTION');

-- CreateTable
CREATE TABLE "voice_uses" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "VoiceKind" NOT NULL,
    "looking" BOOLEAN NOT NULL DEFAULT false,
    "characters" INTEGER,
    "credits" DOUBLE PRECISION,
    "seconds" DOUBLE PRECISION,
    "estUsd" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voice_uses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "voice_uses_userId_createdAt_idx" ON "voice_uses"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "voice_uses_itemId_idx" ON "voice_uses"("itemId");

-- AddForeignKey
ALTER TABLE "voice_uses" ADD CONSTRAINT "voice_uses_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "homework_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_uses" ADD CONSTRAINT "voice_uses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

