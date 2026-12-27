-- A cohort is a full year now, with a fall and a spring semester. A fellow has a track in each one, and
-- sections, teams and homework belong to one. Every cohort until now was one semester, so what's in it moves
-- to that one. Nothing is deleted: cohorts.season, cohorts.year and cohort_memberships.track stay, unread.

-- CreateEnum
CREATE TYPE "Term" AS ENUM ('FALL', 'SPRING');

-- CreateTable
CREATE TABLE "semesters" (
    "id" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "term" "Term" NOT NULL,
    "slug" TEXT NOT NULL,
    "startsOn" DATE,
    "endsOn" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "semesters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "semester_tracks" (
    "membershipId" TEXT NOT NULL,
    "semesterId" TEXT NOT NULL,
    "track" "Track" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "semester_tracks_pkey" PRIMARY KEY ("membershipId","semesterId")
);

-- CreateIndex
CREATE UNIQUE INDEX "semesters_slug_key" ON "semesters"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "semesters_cohortId_term_key" ON "semesters"("cohortId", "term");

-- CreateIndex
CREATE UNIQUE INDEX "semesters_id_cohortId_key" ON "semesters"("id", "cohortId");

-- CreateIndex
CREATE INDEX "semester_tracks_semesterId_idx" ON "semester_tracks"("semesterId");

-- AddForeignKey
ALTER TABLE "semesters" ADD CONSTRAINT "semesters_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "semester_tracks" ADD CONSTRAINT "semester_tracks_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "cohort_memberships"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "semester_tracks" ADD CONSTRAINT "semester_tracks_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES "semesters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Both semesters for each cohort. The one it was keeps the days, and the address too, because homework folders
-- have it as their name. The days of the other one aren't known, and staff can add them.
INSERT INTO "semesters" ("id", "cohortId", "term", "slug", "startsOn", "endsOn", "updatedAt")
SELECT gen_random_uuid()::text, c.id, t.term, CASE WHEN t.was THEN c.slug ELSE c.slug || '-' || lower(t.term::text) END, CASE WHEN t.was THEN c."startsOn" END, CASE WHEN t.was THEN c."endsOn" END, now()
FROM "cohorts" c
CROSS JOIN LATERAL (VALUES ('FALL'::"Term", c.season = 'FALL'), ('SPRING'::"Term", c.season <> 'FALL')) AS t(term, was);

INSERT INTO "semester_tracks" ("membershipId", "semesterId", "track", "updatedAt")
SELECT m.id, s.id, m.track, now()
FROM "cohort_memberships" m
JOIN "cohorts" c ON c.id = m."cohortId"
JOIN "semesters" s ON s.slug = c.slug
WHERE m.track IS NOT NULL;

-- DropIndex
DROP INDEX "homework_items_cohortId_slug_key";

-- DropIndex
DROP INDEX "homework_items_cohortId_week_idx";

-- DropIndex
DROP INDEX "sections_cohortId_slug_key";

-- DropIndex
DROP INDEX "teams_cohortId_name_key";

-- AlterTable
ALTER TABLE "cohorts" ALTER COLUMN "season" DROP NOT NULL,
ALTER COLUMN "year" DROP NOT NULL;

-- AlterTable
ALTER TABLE "homework_items" ADD COLUMN     "semesterId" TEXT;

-- AlterTable
ALTER TABLE "sections" ADD COLUMN     "semesterId" TEXT;

-- AlterTable
ALTER TABLE "teams" ADD COLUMN     "semesterId" TEXT;

UPDATE "homework_items" i SET "semesterId" = s.id FROM "cohorts" c, "semesters" s WHERE c.id = i."cohortId" AND s.slug = c.slug;
UPDATE "sections" i SET "semesterId" = s.id FROM "cohorts" c, "semesters" s WHERE c.id = i."cohortId" AND s.slug = c.slug;
UPDATE "teams" i SET "semesterId" = s.id FROM "cohorts" c, "semesters" s WHERE c.id = i."cohortId" AND s.slug = c.slug;
ALTER TABLE "homework_items" ALTER COLUMN "semesterId" SET NOT NULL;
ALTER TABLE "sections" ALTER COLUMN "semesterId" SET NOT NULL;
ALTER TABLE "teams" ALTER COLUMN "semesterId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "homework_items_semesterId_week_idx" ON "homework_items"("semesterId", "week");

-- CreateIndex
CREATE INDEX "homework_items_cohortId_idx" ON "homework_items"("cohortId");

-- CreateIndex
CREATE UNIQUE INDEX "homework_items_semesterId_slug_key" ON "homework_items"("semesterId", "slug");

-- CreateIndex
CREATE INDEX "sections_cohortId_idx" ON "sections"("cohortId");

-- CreateIndex
CREATE UNIQUE INDEX "sections_semesterId_slug_key" ON "sections"("semesterId", "slug");

-- CreateIndex
CREATE INDEX "teams_cohortId_idx" ON "teams"("cohortId");

-- CreateIndex
CREATE UNIQUE INDEX "teams_semesterId_name_key" ON "teams"("semesterId", "name");

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_semesterId_cohortId_fkey" FOREIGN KEY ("semesterId", "cohortId") REFERENCES "semesters"("id", "cohortId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sections" ADD CONSTRAINT "sections_semesterId_cohortId_fkey" FOREIGN KEY ("semesterId", "cohortId") REFERENCES "semesters"("id", "cohortId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homework_items" ADD CONSTRAINT "homework_items_semesterId_cohortId_fkey" FOREIGN KEY ("semesterId", "cohortId") REFERENCES "semesters"("id", "cohortId") ON DELETE CASCADE ON UPDATE CASCADE;

-- What the two cohorts are called. Their homework folders keep their names.
UPDATE "semesters" s SET slug = 'c12-fall' FROM "cohorts" c WHERE c.id = s."cohortId" AND c.slug = 'spring-2027' AND s.slug = 'spring-2027-fall';
UPDATE "semesters" s SET slug = 'c11-fall' FROM "cohorts" c WHERE c.id = s."cohortId" AND c.slug = 'spring-2026' AND s.slug = 'spring-2026-fall';
UPDATE "cohorts" SET name = 'C12', slug = 'c12' WHERE slug = 'spring-2027' AND NOT EXISTS (SELECT 1 FROM "cohorts" WHERE slug = 'c12');
UPDATE "cohorts" SET name = 'C11', slug = 'c11' WHERE slug = 'spring-2026' AND NOT EXISTS (SELECT 1 FROM "cohorts" WHERE slug = 'c11');

-- What the Data teams read. A person's track is the one of their latest semester that has one, so nobody is in
-- two groups of profile_counts, and `semester_tracks` has both.
DROP VIEW analytics.cohorts;
DROP VIEW analytics.cohort_memberships;
DROP VIEW analytics.profile_counts;

CREATE VIEW analytics.cohorts WITH (security_barrier) AS
SELECT
  c.id          AS cohort_id,
  c.slug        AS slug,
  c.name        AS cohort_name,
  c."startsOn"  AS starts_on,
  c."endsOn"    AS ends_on
FROM public.cohorts c;

CREATE VIEW analytics.semesters WITH (security_barrier) AS
SELECT
  s.id          AS semester_id,
  s."cohortId"  AS cohort_id,
  s.term        AS term,
  s."startsOn"  AS starts_on,
  s."endsOn"    AS ends_on
FROM public.semesters s;

CREATE VIEW analytics.semester_tracks WITH (security_barrier) AS
SELECT
  m."userId"      AS person_id,
  m."cohortId"    AS cohort_id,
  t."semesterId"  AS semester_id,
  t.track         AS track
FROM public.semester_tracks t
JOIN public.cohort_memberships m ON m.id = t."membershipId";

CREATE VIEW analytics.cohort_memberships WITH (security_barrier) AS
SELECT
  m."userId"           AS person_id,
  m."cohortId"         AS cohort_id,
  m.role               AS role,
  latest.track         AS track,
  m."createdAt"::date  AS joined_on
FROM public.cohort_memberships m
LEFT JOIN LATERAL (
  SELECT t.track FROM public.semester_tracks t JOIN public.semesters s ON s.id = t."semesterId" WHERE t."membershipId" = m.id ORDER BY s.term DESC LIMIT 1
) latest ON true;

CREATE VIEW analytics.profile_counts WITH (security_barrier) AS
SELECT
  m.cohort_id                                                 AS cohort_id,
  m.role                                                      AS role,
  m.track                                                     AS track,
  count(*)                                                    AS people,
  count(*) FILTER (WHERE p.visibility = 'PUBLIC')             AS is_public,
  count(*) FILTER (WHERE p.visibility = 'PLATFORM')           AS is_platform,
  count(*) FILTER (WHERE p.visibility = 'PRIVATE')            AS is_private,
  count(*) FILTER (WHERE cardinality(p.skills) > 0)           AS has_skills,
  count(*) FILTER (WHERE coalesce(p.headline, '') <> '')      AS has_headline,
  count(*) FILTER (WHERE coalesce(p.bio, '') <> '')           AS has_bio,
  count(*) FILTER (WHERE p."avatarKey" IS NOT NULL)           AS has_avatar,
  count(*) FILTER (WHERE coalesce(p."linkedinUrl", '') <> '') AS has_linkedin,
  count(*) FILTER (WHERE coalesce(p."githubUrl", '') <> '')   AS has_github_link,
  count(*) FILTER (WHERE coalesce(p."websiteUrl", '') <> '')  AS has_website
FROM analytics.cohort_memberships m
JOIN public.profiles p ON p."userId" = m.person_id
GROUP BY 1, 2, 3
HAVING count(*) >= 5;

GRANT SELECT ON ALL TABLES IN SCHEMA analytics TO ctp_data_reader;
