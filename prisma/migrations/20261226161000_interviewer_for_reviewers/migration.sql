-- A TA's or an instructor's own chat with the interviewer, kept apart from the fellows'.

-- DropIndex
DROP INDEX "chat_messages_itemId_userId_position_key";

-- AlterTable
ALTER TABLE "chat_messages" ADD COLUMN     "looking" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "chat_messages_itemId_userId_looking_position_key" ON "chat_messages"("itemId", "userId", "looking", "position");
