-- CreateEnum
CREATE TYPE "KeyEnvironment" AS ENUM ('STAGING', 'PRODUCTION');

-- DropForeignKey
ALTER TABLE "router_keys" DROP CONSTRAINT "router_keys_teamId_fkey";

-- AlterTable
ALTER TABLE "backend_keys" ADD COLUMN     "teamId" TEXT;

-- AlterTable
ALTER TABLE "router_keys" ADD COLUMN     "environment" "KeyEnvironment",
ALTER COLUMN "userId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "backend_keys_teamId_idx" ON "backend_keys"("teamId");

-- AddForeignKey
ALTER TABLE "router_keys" ADD CONSTRAINT "router_keys_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backend_keys" ADD CONSTRAINT "backend_keys_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A key that a team owned was in one person's name too. From here on it's only the team's. Nobody said where the
-- project runs, so it's production until staff say something else. A key for Claude Code is never a team's.
UPDATE "router_keys" SET "teamId" = NULL WHERE "kind" = 'CODE';

-- Up to now that person used the backend, and from now on the team does.
INSERT INTO "backend_keys" ("backend", "routerId", "teamId", "addedAt")
SELECT open."backend", open."routerId", key."teamId", now()
FROM "backend_keys" open JOIN "router_keys" key ON key."routerId" = open."routerId"
WHERE open."removedAt" IS NULL AND key."teamId" IS NOT NULL;

UPDATE "backend_keys" open SET "removedAt" = now()
FROM "router_keys" key
WHERE key."routerId" = open."routerId" AND key."teamId" IS NOT NULL AND open."removedAt" IS NULL AND open."teamId" IS NULL;

UPDATE "router_keys" SET "userId" = NULL, "environment" = 'PRODUCTION', "pausedByDrop" = false, "pausedByCohortId" = NULL WHERE "teamId" IS NOT NULL;

-- One owner: a person or a team. A team's key says where the project uses it, and is for the models.
ALTER TABLE "router_keys" ADD CONSTRAINT "router_keys_one_owner" CHECK (num_nonnulls("userId", "teamId") = 1);
ALTER TABLE "router_keys" ADD CONSTRAINT "router_keys_team_key" CHECK (("teamId" IS NULL) = ("environment" IS NULL) AND ("teamId" IS NULL OR "kind" = 'MODELS'));
