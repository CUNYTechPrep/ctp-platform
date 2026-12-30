-- AlterTable
ALTER TABLE "project_choices" ADD COLUMN     "maxPeople" INTEGER,
ADD COLUMN     "minPeople" INTEGER;

-- AlterTable
ALTER TABLE "project_pitches" ADD COLUMN     "credit" "ClassCredit",
ADD COLUMN     "maxPeople" INTEGER,
ADD COLUMN     "minPeople" INTEGER;

-- AlterTable
ALTER TABLE "sections" ADD COLUMN     "prepMax" INTEGER,
ADD COLUMN     "prepMin" INTEGER;

-- CreateTable
CREATE TABLE "project_ranks" (
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "place" INTEGER NOT NULL,
    "pitchId" TEXT,
    "choiceId" TEXT,
    "prep" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "project_ranks_pkey" PRIMARY KEY ("itemId","userId","place")
);

-- CreateIndex
CREATE INDEX "project_ranks_pitchId_idx" ON "project_ranks"("pitchId");

-- CreateIndex
CREATE INDEX "project_ranks_choiceId_idx" ON "project_ranks"("choiceId");

-- AddForeignKey
ALTER TABLE "project_ranks" ADD CONSTRAINT "project_ranks_itemId_userId_fkey" FOREIGN KEY ("itemId", "userId") REFERENCES "project_votes"("itemId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_ranks" ADD CONSTRAINT "project_ranks_pitchId_fkey" FOREIGN KEY ("pitchId") REFERENCES "project_pitches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_ranks" ADD CONSTRAINT "project_ranks_choiceId_fkey" FOREIGN KEY ("choiceId") REFERENCES "project_choices"("id") ON DELETE NO ACTION ON UPDATE CASCADE;


-- Written by hand: one thing for each place, places from 1, and no size that can't be.
ALTER TABLE "project_ranks" ADD CONSTRAINT "project_ranks_one" CHECK (num_nonnulls("pitchId", "choiceId", NULLIF("prep", false)) <= 1);
ALTER TABLE "project_ranks" ADD CONSTRAINT "project_ranks_place" CHECK ("place" >= 1);
ALTER TABLE "project_choices" ADD CONSTRAINT "project_choices_sizes" CHECK ("minPeople" >= 1 AND "maxPeople" >= "minPeople");
ALTER TABLE "project_pitches" ADD CONSTRAINT "project_pitches_sizes" CHECK ("minPeople" >= 1 AND "maxPeople" >= "minPeople");
ALTER TABLE "sections" ADD CONSTRAINT "sections_prep_sizes" CHECK ("prepMin" >= 1 AND "prepMax" >= "prepMin");

-- What someone picked first and second is what they ranked first and second. Their own pitch came before both until now, so it's first.
WITH "all" AS (
  SELECT v."itemId", v."userId", 0 AS "was", p."id" AS "pitchId", NULL::text AS "choiceId", false AS "prep"
    FROM "project_votes" v JOIN "project_pitches" p ON p."itemId" = v."itemId" AND p."userId" = v."userId" AND p."live"
  UNION ALL
  SELECT "itemId", "userId", 1, "firstPitchId", "firstChoiceId", "firstPrep" FROM "project_votes"
    WHERE "firstPitchId" IS NOT NULL OR "firstChoiceId" IS NOT NULL OR "firstPrep"
  UNION ALL
  SELECT v."itemId", v."userId", 2, v."secondPitchId", v."secondChoiceId", v."secondPrep" FROM "project_votes" v
    WHERE (v."secondPitchId" IS NOT NULL OR v."secondChoiceId" IS NOT NULL OR v."secondPrep")
)
INSERT INTO "project_ranks" ("itemId", "userId", "place", "pitchId", "choiceId", "prep")
  SELECT "itemId", "userId", row_number() OVER (PARTITION BY "itemId", "userId" ORDER BY "was"), "pitchId", "choiceId", "prep" FROM "all";

-- A pitch alone doesn't turn the homework in anymore, so whoever only pitched ranks their choices too.
UPDATE "submissions" s SET "status" = 'DRAFT', "submittedAt" = NULL
  FROM "homework_items" i
  WHERE i."id" = s."itemId" AND i."kind" = 'PITCH' AND s."status" = 'SUBMITTED'
    AND NOT EXISTS (SELECT 1 FROM "project_votes" v WHERE v."itemId" = s."itemId" AND v."userId" = s."userId");
