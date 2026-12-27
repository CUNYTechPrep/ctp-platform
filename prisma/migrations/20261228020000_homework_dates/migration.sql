-- CreateTable
CREATE TABLE "homework_dates" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "week" INTEGER,
    "itemId" TEXT,
    "held" BOOLEAN NOT NULL DEFAULT false,
    "goesOutAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "homework_dates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "homework_publications" (
    "versionId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "homework_publications_pkey" PRIMARY KEY ("versionId","sectionId")
);

-- CreateIndex
CREATE INDEX "homework_dates_itemId_idx" ON "homework_dates"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "homework_dates_sectionId_week_key" ON "homework_dates"("sectionId", "week");

-- CreateIndex
CREATE UNIQUE INDEX "homework_dates_sectionId_itemId_key" ON "homework_dates"("sectionId", "itemId");

-- CreateIndex
CREATE INDEX "homework_publications_sectionId_idx" ON "homework_publications"("sectionId");

-- AddForeignKey
ALTER TABLE "homework_dates" ADD CONSTRAINT "homework_dates_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homework_dates" ADD CONSTRAINT "homework_dates_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "homework_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homework_publications" ADD CONSTRAINT "homework_publications_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "homework_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homework_publications" ADD CONSTRAINT "homework_publications_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "homework_dates" ADD CONSTRAINT "homework_dates_week_or_item" CHECK (num_nonnulls("week", "itemId") = 1);
ALTER TABLE "homework_dates" ADD CONSTRAINT "homework_dates_held_or_time" CHECK ("held" = ("goesOutAt" IS NULL));

-- Until now nothing went out by itself. So every item that was only a draft is held in each of its
-- sections, and what's published stays out for all of them.
INSERT INTO "homework_dates" ("id", "sectionId", "itemId", "held", "updatedAt")
SELECT gen_random_uuid()::text, s."id", i."id", true, now()
FROM "homework_items" i
JOIN "sections" s ON s."semesterId" = i."semesterId" AND s."track" = i."track" AND (i."sectionId" IS NULL OR i."sectionId" = s."id")
WHERE NOT EXISTS (SELECT 1 FROM "homework_versions" v WHERE v."itemId" = i."id" AND v."publishedAt" IS NOT NULL);
