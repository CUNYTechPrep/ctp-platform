-- CreateEnum
CREATE TYPE "ProjectWork" AS ENUM ('FRONT_END', 'BACK_END', 'AI');

-- CreateEnum
CREATE TYPE "ClassCredit" AS ENUM ('YES', 'NO', 'NOT_SURE');

-- AlterEnum
ALTER TYPE "HomeworkKind" ADD VALUE 'PITCH';

-- AlterTable
ALTER TABLE "homework_items" ADD COLUMN     "startsFromId" TEXT;

-- AlterTable
ALTER TABLE "sections" ADD COLUMN     "prepAbout" TEXT;

-- CreateTable
CREATE TABLE "project_dates" (
    "itemId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "pitchesDueAt" TIMESTAMP(3) NOT NULL,
    "votesDueAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_dates_pkey" PRIMARY KEY ("itemId","sectionId")
);

-- CreateTable
CREATE TABLE "project_choices" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL,
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_choices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_pitches" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "live" BOOLEAN DEFAULT true,
    "title" TEXT NOT NULL,
    "problem" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "canDo" TEXT[],
    "solo" BOOLEAN NOT NULL DEFAULT false,
    "lookingFor" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_pitches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_votes" (
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "firstPitchId" TEXT,
    "firstChoiceId" TEXT,
    "secondPitchId" TEXT,
    "secondChoiceId" TEXT,
    "firstPrep" BOOLEAN NOT NULL DEFAULT false,
    "secondPrep" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT NOT NULL DEFAULT '',
    "teammates" TEXT NOT NULL DEFAULT '',
    "work" "ProjectWork"[],
    "credit" "ClassCredit" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_votes_pkey" PRIMARY KEY ("itemId","userId")
);

-- CreateIndex
CREATE INDEX "project_dates_sectionId_idx" ON "project_dates"("sectionId");

-- CreateIndex
CREATE INDEX "project_choices_sectionId_idx" ON "project_choices"("sectionId");

-- CreateIndex
CREATE INDEX "project_pitches_userId_idx" ON "project_pitches"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "project_pitches_itemId_userId_live_key" ON "project_pitches"("itemId", "userId", "live");

-- CreateIndex
CREATE INDEX "project_votes_userId_idx" ON "project_votes"("userId");

-- CreateIndex
CREATE INDEX "project_votes_firstPitchId_idx" ON "project_votes"("firstPitchId");

-- CreateIndex
CREATE INDEX "project_votes_firstChoiceId_idx" ON "project_votes"("firstChoiceId");

-- CreateIndex
CREATE INDEX "project_votes_secondPitchId_idx" ON "project_votes"("secondPitchId");

-- CreateIndex
CREATE INDEX "project_votes_secondChoiceId_idx" ON "project_votes"("secondChoiceId");

-- CreateIndex
CREATE INDEX "homework_items_startsFromId_idx" ON "homework_items"("startsFromId");

-- AddForeignKey
ALTER TABLE "homework_items" ADD CONSTRAINT "homework_items_startsFromId_fkey" FOREIGN KEY ("startsFromId") REFERENCES "homework_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_dates" ADD CONSTRAINT "project_dates_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "homework_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_dates" ADD CONSTRAINT "project_dates_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_choices" ADD CONSTRAINT "project_choices_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_pitches" ADD CONSTRAINT "project_pitches_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "homework_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_pitches" ADD CONSTRAINT "project_pitches_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_votes" ADD CONSTRAINT "project_votes_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "homework_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_votes" ADD CONSTRAINT "project_votes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_votes" ADD CONSTRAINT "project_votes_firstPitchId_fkey" FOREIGN KEY ("firstPitchId") REFERENCES "project_pitches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_votes" ADD CONSTRAINT "project_votes_secondPitchId_fkey" FOREIGN KEY ("secondPitchId") REFERENCES "project_pitches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_votes" ADD CONSTRAINT "project_votes_firstChoiceId_fkey" FOREIGN KEY ("firstChoiceId") REFERENCES "project_choices"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_votes" ADD CONSTRAINT "project_votes_secondChoiceId_fkey" FOREIGN KEY ("secondChoiceId") REFERENCES "project_choices"("id") ON DELETE NO ACTION ON UPDATE CASCADE;


-- Written by hand: a pick is a pitch, a line of the list or interview prep, never two of them, and nobody picks the same thing twice.
ALTER TABLE "project_votes" ADD CONSTRAINT "project_votes_one_first" CHECK (num_nonnulls("firstPitchId", "firstChoiceId", NULLIF("firstPrep", false)) <= 1);
ALTER TABLE "project_votes" ADD CONSTRAINT "project_votes_one_second" CHECK (num_nonnulls("secondPitchId", "secondChoiceId", NULLIF("secondPrep", false)) <= 1);
ALTER TABLE "project_votes" ADD CONSTRAINT "project_votes_not_twice" CHECK ("firstPitchId" <> "secondPitchId" AND "firstChoiceId" <> "secondChoiceId" AND NOT ("firstPrep" AND "secondPrep"));
ALTER TABLE "project_pitches" ADD CONSTRAINT "project_pitches_live" CHECK ("live");
ALTER TABLE "project_dates" ADD CONSTRAINT "project_dates_in_order" CHECK ("pitchesDueAt" <= "votesDueAt");
