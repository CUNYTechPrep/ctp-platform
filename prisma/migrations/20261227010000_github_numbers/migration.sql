-- The number of the GitHub account that an invitation or a place in a section is for.
-- Rows from before have none. They still go by the login.
-- AlterTable
ALTER TABLE "invitations" ADD COLUMN "githubId" TEXT;

-- AlterTable
ALTER TABLE "section_members" ADD COLUMN "githubId" TEXT;

-- CreateIndex
CREATE INDEX "invitations_githubId_idx" ON "invitations"("githubId");

-- CreateIndex
CREATE INDEX "section_members_githubId_idx" ON "section_members"("githubId");

-- CreateIndex
CREATE UNIQUE INDEX "section_members_sectionId_githubId_key" ON "section_members"("sectionId", "githubId");
