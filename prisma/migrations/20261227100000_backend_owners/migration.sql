-- CreateTable
CREATE TABLE "backend_owners" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "backend" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backend_owners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backend_keys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "backend" TEXT NOT NULL,
    "routerId" TEXT NOT NULL,
    "userId" TEXT,
    "fellow" BOOLEAN NOT NULL DEFAULT false,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "backend_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_key" (
    "id" TEXT NOT NULL DEFAULT 'platform',
    "routerId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_key_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "backend_owners_userId_idx" ON "backend_owners"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "backend_owners_backend_userId_key" ON "backend_owners"("backend", "userId");

-- CreateIndex
CREATE INDEX "backend_keys_backend_addedAt_idx" ON "backend_keys"("backend", "addedAt");

-- CreateIndex
CREATE INDEX "backend_keys_routerId_idx" ON "backend_keys"("routerId");

-- CreateIndex
CREATE INDEX "backend_keys_userId_idx" ON "backend_keys"("userId");

-- AddForeignKey
ALTER TABLE "backend_owners" ADD CONSTRAINT "backend_owners_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backend_keys" ADD CONSTRAINT "backend_keys_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
