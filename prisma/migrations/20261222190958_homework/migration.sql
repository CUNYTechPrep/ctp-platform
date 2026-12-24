-- CreateEnum
CREATE TYPE "SectionRole" AS ENUM ('FELLOW', 'TA', 'INSTRUCTOR');

-- CreateEnum
CREATE TYPE "HomeworkKind" AS ENUM ('CODE', 'WRITING', 'TICK');

-- CreateEnum
CREATE TYPE "DiagramPieces" AS ENUM ('NONE', 'TABLES', 'ALL');

-- CreateEnum
CREATE TYPE "CodeLanguage" AS ENUM ('TYPESCRIPT', 'PYTHON');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('DRAFT', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "HintSource" AS ENUM ('HAIKU', 'WRITTEN');

-- CreateTable
CREATE TABLE "sections" (
    "id" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "section_members" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "userId" TEXT,
    "githubLogin" TEXT NOT NULL,
    "role" "SectionRole" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "section_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_sessions" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "week" INTEGER NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "homework_items" (
    "id" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "sectionId" TEXT,
    "week" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "slug" TEXT NOT NULL,
    "kind" "HomeworkKind" NOT NULL,
    "sheetHeading" TEXT NOT NULL,
    "diagrams" "DiagramPieces" NOT NULL DEFAULT 'NONE',
    "hintsOn" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "homework_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "homework_versions" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "appMap" JSONB,
    "testParams" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "diagrams" "DiagramPieces" NOT NULL DEFAULT 'NONE',
    "hintsOn" BOOLEAN NOT NULL DEFAULT true,
    "contentHash" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "homework_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "starter_codes" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "language" "CodeLanguage" NOT NULL,
    "functionName" TEXT NOT NULL,
    "code" TEXT NOT NULL,

    CONSTRAINT "starter_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_cases" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "input" JSONB NOT NULL,
    "expected" JSONB NOT NULL,

    CONSTRAINT "test_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "homework_staff_notes" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "neverSay" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "homework_staff_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hint_notes" (
    "id" TEXT NOT NULL,
    "staffNotesId" TEXT NOT NULL,
    "tier" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "writtenHint" TEXT NOT NULL,

    CONSTRAINT "hint_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submissions" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'DRAFT',
    "body" TEXT NOT NULL DEFAULT '',
    "language" "CodeLanguage",
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "code_drafts" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "language" "CodeLanguage" NOT NULL,
    "code" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "code_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hints" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "tier" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "source" "HintSource" NOT NULL,
    "workHash" TEXT NOT NULL,
    "tokensIn" INTEGER NOT NULL DEFAULT 0,
    "tokensOut" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hints_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sections_cohortId_slug_key" ON "sections"("cohortId", "slug");

-- CreateIndex
CREATE INDEX "section_members_userId_idx" ON "section_members"("userId");

-- CreateIndex
CREATE INDEX "section_members_githubLogin_idx" ON "section_members"("githubLogin");

-- CreateIndex
CREATE UNIQUE INDEX "section_members_sectionId_githubLogin_key" ON "section_members"("sectionId", "githubLogin");

-- CreateIndex
CREATE UNIQUE INDEX "section_members_sectionId_userId_key" ON "section_members"("sectionId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "class_sessions_sectionId_week_key" ON "class_sessions"("sectionId", "week");

-- CreateIndex
CREATE INDEX "homework_items_cohortId_week_idx" ON "homework_items"("cohortId", "week");

-- CreateIndex
CREATE INDEX "homework_items_sectionId_idx" ON "homework_items"("sectionId");

-- CreateIndex
CREATE UNIQUE INDEX "homework_items_cohortId_slug_key" ON "homework_items"("cohortId", "slug");

-- CreateIndex
CREATE INDEX "homework_versions_itemId_publishedAt_idx" ON "homework_versions"("itemId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "homework_versions_itemId_number_key" ON "homework_versions"("itemId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "starter_codes_versionId_language_key" ON "starter_codes"("versionId", "language");

-- CreateIndex
CREATE UNIQUE INDEX "test_cases_versionId_position_key" ON "test_cases"("versionId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "homework_staff_notes_versionId_key" ON "homework_staff_notes"("versionId");

-- CreateIndex
CREATE UNIQUE INDEX "hint_notes_staffNotesId_tier_key" ON "hint_notes"("staffNotesId", "tier");

-- CreateIndex
CREATE INDEX "submissions_userId_idx" ON "submissions"("userId");

-- CreateIndex
CREATE INDEX "submissions_versionId_idx" ON "submissions"("versionId");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_itemId_userId_key" ON "submissions"("itemId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "code_drafts_submissionId_language_key" ON "code_drafts"("submissionId", "language");

-- CreateIndex
CREATE INDEX "hints_createdAt_idx" ON "hints"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "hints_submissionId_tier_key" ON "hints"("submissionId", "tier");

-- AddForeignKey
ALTER TABLE "sections" ADD CONSTRAINT "sections_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_members" ADD CONSTRAINT "section_members_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_members" ADD CONSTRAINT "section_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homework_items" ADD CONSTRAINT "homework_items_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homework_items" ADD CONSTRAINT "homework_items_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homework_versions" ADD CONSTRAINT "homework_versions_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "homework_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "starter_codes" ADD CONSTRAINT "starter_codes_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "homework_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_cases" ADD CONSTRAINT "test_cases_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "homework_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homework_staff_notes" ADD CONSTRAINT "homework_staff_notes_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "homework_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hint_notes" ADD CONSTRAINT "hint_notes_staffNotesId_fkey" FOREIGN KEY ("staffNotesId") REFERENCES "homework_staff_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "homework_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "homework_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "code_drafts" ADD CONSTRAINT "code_drafts_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hints" ADD CONSTRAINT "hints_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
