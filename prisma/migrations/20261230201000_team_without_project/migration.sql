-- AlterTable
ALTER TABLE "teams" ADD COLUMN     "noProject" BOOLEAN NOT NULL DEFAULT false;


-- Written by hand: a team without a project has nothing about one, so it never gets a public page.
ALTER TABLE "teams" ADD CONSTRAINT "teams_no_project" CHECK (NOT "noProject" OR ("project" = '' AND "projectUrl" IS NULL AND "repoUrl" IS NULL));
