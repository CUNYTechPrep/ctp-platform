-- CreateEnum
CREATE TYPE "ChatKind" AS ENUM ('MESSAGE', 'STUCK', 'DONE', 'ANSWER', 'QUESTION', 'HINT', 'CLOSING');

-- AlterTable
ALTER TABLE "homework_items" ADD COLUMN     "interviewerOn" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "homework_versions" ADD COLUMN     "interviewerOn" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "homework_staff_notes" ADD COLUMN     "closingNote" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "closingQuestions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "theirsToDecide" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "interview_facts" (
    "id" TEXT NOT NULL,
    "staffNotesId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,

    CONSTRAINT "interview_facts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" "ChatKind" NOT NULL,
    "opensHint" BOOLEAN NOT NULL DEFAULT false,
    "replyHash" TEXT,
    "source" "HintSource",
    "tier" INTEGER,
    "notCovered" BOOLEAN NOT NULL DEFAULT false,
    "tokensIn" INTEGER NOT NULL DEFAULT 0,
    "tokensOut" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "interview_facts_staffNotesId_position_key" ON "interview_facts"("staffNotesId", "position");

-- CreateIndex
CREATE INDEX "chat_messages_userId_createdAt_idx" ON "chat_messages"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "chat_messages_itemId_userId_position_key" ON "chat_messages"("itemId", "userId", "position");

-- AddForeignKey
ALTER TABLE "interview_facts" ADD CONSTRAINT "interview_facts_staffNotesId_fkey" FOREIGN KEY ("staffNotesId") REFERENCES "homework_staff_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "homework_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
