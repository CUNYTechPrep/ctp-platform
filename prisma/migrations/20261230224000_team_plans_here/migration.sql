-- AlterTable
ALTER TABLE "teams" ADD COLUMN     "northStar" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "northStarAt" TIMESTAMP(3),
ADD COLUMN     "plansHere" BOOLEAN NOT NULL DEFAULT true;


-- A partner's team has its own ways, so it doesn't plan here until staff turn it on.
UPDATE "teams" SET "plansHere" = false WHERE EXISTS (SELECT 1 FROM "team_partners" WHERE "team_partners"."teamId" = "teams"."id");
