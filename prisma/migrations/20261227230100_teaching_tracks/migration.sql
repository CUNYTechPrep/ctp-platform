-- Who teaches which track, and the track of a section and its homework. Everything so far is web dev.
CREATE TABLE "teaching_tracks" (
    "userId" TEXT NOT NULL,
    "instructor" "Track"[] DEFAULT ARRAY[]::"Track"[],
    "ta" "Track"[] DEFAULT ARRAY[]::"Track"[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "teaching_tracks_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "teaching_tracks" ADD CONSTRAINT "teaching_tracks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "sections" ADD COLUMN "track" "Track" NOT NULL DEFAULT 'WEB_DEV';
ALTER TABLE "homework_items" ADD COLUMN "track" "Track" NOT NULL DEFAULT 'WEB_DEV';

ALTER TABLE "invitations" ADD COLUMN "staffRoles" "StaffRole"[] DEFAULT ARRAY[]::"StaffRole"[],
ADD COLUMN "extraPermissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "instructorTracks" "Track"[] DEFAULT ARRAY[]::"Track"[],
ADD COLUMN "taTracks" "Track"[] DEFAULT ARRAY[]::"Track"[];

-- Whoever teaches or is a TA in a cohort that isn't over keeps what they have: they get the role and the track.
CREATE TEMPORARY TABLE teaches AS
SELECT m."userId", bool_or(m.role = 'INSTRUCTOR') AS instructor, bool_or(m.role = 'TA') AS ta
FROM "section_members" m
JOIN "sections" s ON s.id = m."sectionId"
JOIN "cohorts" c ON c.id = s."cohortId"
JOIN "users" u ON u.id = m."userId"
WHERE m.role <> 'FELLOW' AND u.role IS NOT NULL AND u.status <> 'CLOSED' AND (c."endsOn" IS NULL OR c."endsOn" >= CURRENT_DATE)
GROUP BY m."userId";

INSERT INTO "teaching_tracks" ("userId", "instructor", "ta", "updatedAt")
SELECT "userId", CASE WHEN instructor THEN ARRAY['WEB_DEV']::"Track"[] ELSE ARRAY[]::"Track"[] END, CASE WHEN ta THEN ARRAY['WEB_DEV']::"Track"[] ELSE ARRAY[]::"Track"[] END, CURRENT_TIMESTAMP
FROM teaches;

-- The order is MAIN_FIRST in lib/roles.ts: the first one is the main role.
UPDATE "users" u SET role = r.roles[1], "extraRoles" = r.roles[2:]
FROM (
  SELECT t."userId", ARRAY(
    SELECT o.role FROM unnest(ARRAY['STAFF', 'INSTRUCTOR', 'FELLOW', 'TA', 'ALUMNI', 'MENTOR', 'EPL_PARTNER']::"Role"[]) WITH ORDINALITY AS o(role, place)
    WHERE o.role = was.role OR o.role = ANY (was."extraRoles") OR (o.role = 'INSTRUCTOR' AND t.instructor) OR (o.role = 'TA' AND t.ta)
    ORDER BY o.place
  ) AS roles
  FROM teaches t JOIN "users" was ON was.id = t."userId"
) r
WHERE u.id = r."userId";
DROP TABLE teaches;

-- Router keys have a permission of their own now. Whoever got a track's fellows as a single permission had its keys too.
UPDATE "staff_access" SET "extraPermissions" = "extraPermissions" || 'web_dev.keys'::TEXT WHERE 'web_dev.fellows' = ANY ("extraPermissions");
UPDATE "staff_access" SET "extraPermissions" = "extraPermissions" || 'data_science.keys'::TEXT WHERE 'data_science.fellows' = ANY ("extraPermissions");
