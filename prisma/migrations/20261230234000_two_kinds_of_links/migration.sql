-- CreateEnum
CREATE TYPE "TeamLinkKind" AS ENUM ('APP', 'HELP');

-- DropForeignKey
ALTER TABLE "teams" DROP CONSTRAINT "teams_sharedId_semesterId_fkey";

-- DropIndex
DROP INDEX "teams_sharedId_idx";

-- AlterTable
ALTER TABLE "shared_projects" ADD COLUMN     "kind" "TeamLinkKind" NOT NULL DEFAULT 'APP';

-- CreateTable
CREATE TABLE "shared_project_teams" (
    "sharedId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "semesterId" TEXT NOT NULL,
    "app" BOOLEAN,

    CONSTRAINT "shared_project_teams_pkey" PRIMARY KEY ("sharedId","teamId")
);

-- CreateIndex
CREATE UNIQUE INDEX "shared_project_teams_teamId_app_key" ON "shared_project_teams"("teamId", "app");

-- CreateIndex
CREATE UNIQUE INDEX "teams_id_semesterId_key" ON "teams"("id", "semesterId");

-- AddForeignKey
ALTER TABLE "shared_project_teams" ADD CONSTRAINT "shared_project_teams_sharedId_semesterId_fkey" FOREIGN KEY ("sharedId", "semesterId") REFERENCES "shared_projects"("id", "semesterId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_project_teams" ADD CONSTRAINT "shared_project_teams_teamId_semesterId_fkey" FOREIGN KEY ("teamId", "semesterId") REFERENCES "teams"("id", "semesterId") ON DELETE CASCADE ON UPDATE CASCADE;


-- By hand: teams that review each other's work help each other. All others build one app.
UPDATE "shared_projects" SET "kind" = 'HELP' WHERE "about" ~* '\mreview';

-- By hand: the teams that are connected now stay connected.
INSERT INTO "shared_project_teams" ("sharedId", "teamId", "semesterId", "app")
SELECT "teams"."sharedId", "teams"."id", "teams"."semesterId", CASE WHEN "shared_projects"."kind" = 'APP' THEN true END
FROM "teams" JOIN "shared_projects" ON "shared_projects"."id" = "teams"."sharedId";
