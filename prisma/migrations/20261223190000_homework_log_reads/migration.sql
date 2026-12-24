-- CreateTable
CREATE TABLE "log_reads" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokensIn" INTEGER NOT NULL DEFAULT 0,
    "tokensOut" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "log_reads_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "log_reads_userId_createdAt_idx" ON "log_reads"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "log_reads_itemId_idx" ON "log_reads"("itemId");

-- AddForeignKey
ALTER TABLE "log_reads" ADD CONSTRAINT "log_reads_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "homework_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "log_reads" ADD CONSTRAINT "log_reads_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
