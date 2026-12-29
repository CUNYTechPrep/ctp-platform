-- CreateEnum
CREATE TYPE "ClassTextKind" AS ENUM ('WEEK', 'HOMEWORK_GUIDE', 'LADDER', 'INTERVIEW_PREP');

-- CreateTable
CREATE TABLE "class_texts" (
    "id" TEXT NOT NULL,
    "semesterId" TEXT NOT NULL,
    "track" "Track" NOT NULL,
    "kind" "ClassTextKind" NOT NULL,
    "week" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "speaker" TEXT NOT NULL DEFAULT '',
    "published" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "savedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_texts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_text_sections" (
    "textId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "speaker" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_text_sections_pkey" PRIMARY KEY ("textId","sectionId")
);

-- CreateIndex
CREATE INDEX "class_texts_savedById_idx" ON "class_texts"("savedById");

-- CreateIndex
CREATE UNIQUE INDEX "class_texts_semesterId_track_kind_week_key" ON "class_texts"("semesterId", "track", "kind", "week");

-- CreateIndex
CREATE INDEX "class_text_sections_sectionId_idx" ON "class_text_sections"("sectionId");

-- AddForeignKey
ALTER TABLE "class_texts" ADD CONSTRAINT "class_texts_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES "semesters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_texts" ADD CONSTRAINT "class_texts_savedById_fkey" FOREIGN KEY ("savedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_text_sections" ADD CONSTRAINT "class_text_sections_textId_fkey" FOREIGN KEY ("textId") REFERENCES "class_texts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_text_sections" ADD CONSTRAINT "class_text_sections_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Only a week of the syllabus has a week.
ALTER TABLE "class_texts" ADD CONSTRAINT "class_texts_week_check" CHECK (("kind" = 'WEEK') = ("week" > 0));
