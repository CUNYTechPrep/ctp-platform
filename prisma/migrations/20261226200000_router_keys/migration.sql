-- CreateEnum
CREATE TYPE "RouterKeyKind" AS ENUM ('CODE', 'MODELS');

-- CreateTable
CREATE TABLE "router_keys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "routerId" TEXT NOT NULL,
    "kind" "RouterKeyKind" NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "router_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "router_keys_routerId_key" ON "router_keys"("routerId");

-- CreateIndex
CREATE INDEX "router_keys_userId_idx" ON "router_keys"("userId");

-- AddForeignKey
ALTER TABLE "router_keys" ADD CONSTRAINT "router_keys_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every key that was linked before is one for Claude Code.
INSERT INTO "router_keys" ("routerId", "kind", "userId", "createdAt")
SELECT "id", 'CODE', "userId", "createdAt" FROM "code_keys";
