-- A profile's address is a random UUID now, so it says nothing about whose it is.
-- This drops the name addresses (maya-okafor). Links to those stop working.
-- AlterTable
ALTER TABLE "profiles" ADD COLUMN "publicId" UUID NOT NULL DEFAULT gen_random_uuid();

-- DropIndex
DROP INDEX "profiles_slug_key";

-- AlterTable
ALTER TABLE "profiles" DROP COLUMN "slug";

-- CreateIndex
CREATE UNIQUE INDEX "profiles_publicId_key" ON "profiles"("publicId");
