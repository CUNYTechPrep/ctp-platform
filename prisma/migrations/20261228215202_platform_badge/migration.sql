-- AlterTable
ALTER TABLE "github_issues" ADD COLUMN     "authorId" TEXT,
ADD COLUMN     "reverts" INTEGER;

-- AlterTable
ALTER TABLE "github_reviews" ADD COLUMN     "approved" BOOLEAN NOT NULL DEFAULT false;
