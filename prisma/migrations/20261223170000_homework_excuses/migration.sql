-- CreateEnum
CREATE TYPE "ExcuseStatus" AS ENUM ('ASKED', 'APPROVED', 'DECLINED');

-- CreateTable
CREATE TABLE "excuse_requests" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ExcuseStatus" NOT NULL DEFAULT 'ASKED',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "excuse_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "excuse_requests_userId_idx" ON "excuse_requests"("userId");

-- CreateIndex
CREATE INDEX "excuse_requests_decidedById_idx" ON "excuse_requests"("decidedById");

-- CreateIndex
CREATE UNIQUE INDEX "excuse_requests_itemId_userId_key" ON "excuse_requests"("itemId", "userId");

-- AddForeignKey
ALTER TABLE "excuse_requests" ADD CONSTRAINT "excuse_requests_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "homework_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "excuse_requests" ADD CONSTRAINT "excuse_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "excuse_requests" ADD CONSTRAINT "excuse_requests_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
