-- CreateTable
CREATE TABLE "drawing_asks" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokensIn" INTEGER NOT NULL DEFAULT 0,
    "tokensOut" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "drawing_asks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "drawing_asks_userId_createdAt_idx" ON "drawing_asks"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "drawing_asks_itemId_idx" ON "drawing_asks"("itemId");

-- AddForeignKey
ALTER TABLE "drawing_asks" ADD CONSTRAINT "drawing_asks_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "homework_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drawing_asks" ADD CONSTRAINT "drawing_asks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
