-- Recruiters and guests have no accounts (docs/adr/2026-12-26-no-recruiter-or-guest-role.md),
-- so the two roles go. An account that has no role yet has NULL, and opens nothing.

-- A real account, or anything else with one of the roles, is for staff to settle. Nothing is changed then.
DO $$
DECLARE
  accounts int;
  others int;
BEGIN
  SELECT count(*) INTO accounts FROM "users"
  WHERE "role" IN ('RECRUITER', 'GUEST')
    AND "email" !~* '(@|\.)(example\.(com|net|org)|example|test|invalid)$';
  SELECT (SELECT count(*) FROM "invitations" WHERE "role" IN ('RECRUITER', 'GUEST'))
    + (SELECT count(*) FROM "cohort_memberships" WHERE "role" IN ('RECRUITER', 'GUEST'))
    + (SELECT count(*) FROM "feature_flags" WHERE "roles" && ARRAY['RECRUITER', 'GUEST']::"Role"[])
  INTO others;
  IF accounts + others > 0 THEN
    RAISE EXCEPTION 'The recruiter and guest roles are still in use: % real account(s), and % invitation(s), cohort membership(s) or feature flag(s). Nothing was changed. Give each account another role or remove it, and settle the others, then run this again.', accounts, others;
  END IF;
END $$;

-- These read a role, so the type can't change under them. They come back below.
DROP VIEW analytics.people;
DROP VIEW analytics.feature_flags;
DROP VIEW analytics.cohort_memberships;
DROP VIEW analytics.invitations;
DROP VIEW analytics.event_counts;
DROP VIEW analytics.profile_counts;

ALTER TABLE "users" DROP CONSTRAINT "users_extraRoles_check";
ALTER TABLE "users" DROP CONSTRAINT "users_roles_can_sign_in_check";
ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT, ALTER COLUMN "role" DROP NOT NULL;

-- Only made-up accounts are left with one of the two. The seed removes those.
UPDATE "users" SET "role" = NULL WHERE "role" IN ('RECRUITER', 'GUEST');

CREATE TYPE "Role_new" AS ENUM ('FELLOW', 'MENTOR', 'ALUMNI', 'STAFF', 'EPL_PARTNER');
ALTER TABLE "users" ALTER COLUMN "extraRoles" DROP DEFAULT;
ALTER TABLE "feature_flags" ALTER COLUMN "roles" DROP DEFAULT;
ALTER TABLE "users" ALTER COLUMN "role" TYPE "Role_new" USING ("role"::text::"Role_new");
ALTER TABLE "users" ALTER COLUMN "extraRoles" TYPE "Role_new"[] USING ("extraRoles"::text[]::"Role_new"[]);
ALTER TABLE "cohort_memberships" ALTER COLUMN "role" TYPE "Role_new" USING ("role"::text::"Role_new");
ALTER TABLE "invitations" ALTER COLUMN "role" TYPE "Role_new" USING ("role"::text::"Role_new");
ALTER TABLE "feature_flags" ALTER COLUMN "roles" TYPE "Role_new"[] USING ("roles"::text[]::"Role_new"[]);
DROP TYPE "Role";
ALTER TYPE "Role_new" RENAME TO "Role";
ALTER TABLE "users" ALTER COLUMN "extraRoles" SET DEFAULT ARRAY[]::"Role"[];
ALTER TABLE "feature_flags" ALTER COLUMN "roles" SET DEFAULT ARRAY[]::"Role"[];

-- The main role isn't repeated, and nobody has other roles without one.
ALTER TABLE "users" ADD CONSTRAINT "users_extraRoles_check" CHECK (
  ("role" IS NULL OR NOT ("role" = ANY ("extraRoles")))
  AND ("role" IS NOT NULL OR cardinality("extraRoles") = 0)
);

-- As before: partners sign in only by email link, and fellows and staff only with GitHub.
ALTER TABLE "users" ADD CONSTRAINT "users_roles_can_sign_in_check" CHECK (
  NOT (
    array_append("extraRoles", "role") && ARRAY['EPL_PARTNER']::"Role"[]
    AND array_append("extraRoles", "role") && ARRAY['FELLOW', 'STAFF']::"Role"[]
  )
);

-- The same views as before. People without a role aren't in the program, so they're not in analytics.people.
CREATE VIEW analytics.people WITH (security_barrier) AS
SELECT
  u.id                                   AS person_id,
  u.role                                 AS role,
  array_prepend(u.role, u."extraRoles")  AS roles,
  u."emailVerified"                      AS email_verified,
  (u."githubLogin" IS NOT NULL)          AS has_github,
  u."createdAt"::date                    AS joined_on
FROM public.users u
WHERE u.status::text <> 'CLOSED' AND u.role IS NOT NULL;

CREATE VIEW analytics.feature_flags WITH (security_barrier) AS
SELECT
  f.key                AS flag_key,
  f.enabled            AS enabled,
  f."rolloutPercent"   AS rollout_percent,
  f.roles              AS roles,
  f."updatedAt"        AS updated_at
FROM public.feature_flags f;

CREATE VIEW analytics.cohort_memberships WITH (security_barrier) AS
SELECT
  m."userId"           AS person_id,
  m."cohortId"         AS cohort_id,
  m.role               AS role,
  m.track              AS track,
  m."createdAt"::date  AS joined_on
FROM public.cohort_memberships m;

CREATE VIEW analytics.invitations WITH (security_barrier) AS
SELECT
  i.role                         AS role,
  i."cohortId"                   AS cohort_id,
  i."organizationId"             AS organization_id,
  (i.email IS NOT NULL)          AS by_email,
  (i."githubLogin" IS NOT NULL)  AS by_github,
  i."createdAt"::date            AS created_on,
  i."expiresAt"::date            AS expires_on,
  i."acceptedAt"::date           AS accepted_on,
  i."revokedAt"::date            AS revoked_on
FROM public.invitations i;

CREATE VIEW analytics.event_counts WITH (security_barrier) AS
SELECT
  e."occurredAt"::date         AS day,
  e.name                       AS event_name,
  e.module                     AS module,
  u.role                       AS role,
  count(*)                     AS events,
  count(DISTINCT e."actorId")  AS people
FROM public.events e
LEFT JOIN public.users u ON u.id = e."actorId"
GROUP BY 1, 2, 3, 4;

CREATE VIEW analytics.profile_counts WITH (security_barrier) AS
SELECT
  m."cohortId"                                                AS cohort_id,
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
FROM public.cohort_memberships m
JOIN public.profiles p ON p."userId" = m."userId"
GROUP BY 1, 2, 3
HAVING count(*) >= 5;

GRANT SELECT ON ALL TABLES IN SCHEMA analytics TO ctp_data_reader;
