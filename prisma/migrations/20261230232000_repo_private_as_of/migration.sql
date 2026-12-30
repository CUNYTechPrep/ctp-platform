-- AlterTable
ALTER TABLE "github_repos" ADD COLUMN     "privateAsOf" TIMESTAMP(3);

-- A repo that's private now only opens for something newer than this.
UPDATE "github_repos" SET "privateAsOf" = CURRENT_TIMESTAMP AT TIME ZONE 'UTC' WHERE "private";
