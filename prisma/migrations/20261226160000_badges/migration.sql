-- CreateEnum
CREATE TYPE "BadgeKind" AS ENUM ('LEVEL', 'TPM', 'DEVOPS', 'SECURITY', 'PLATFORM');

-- CreateTable
CREATE TABLE "badges" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "BadgeKind" NOT NULL,
    "level" INTEGER,
    "shown" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "badges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "badges_userId_kind_key" ON "badges"("userId", "kind");

-- AddForeignKey
ALTER TABLE "badges" ADD CONSTRAINT "badges_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only the ladder has levels, and nobody has a row for FE1.
ALTER TABLE "badges" ADD CONSTRAINT "badges_level_check" CHECK (CASE WHEN "kind" = 'LEVEL' THEN "level" IS NOT NULL AND "level" BETWEEN 2 AND 4 ELSE "level" IS NULL END);
