-- AlterTable
ALTER TABLE "github_issues" ADD COLUMN     "closing" INTEGER[];

-- AlterTable
ALTER TABLE "team_sprints" ADD COLUMN     "startedAt" TIMESTAMP(3);

