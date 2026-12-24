-- Read-only, masked views for the Data teams (docs/data-teams.md, ADR 0011).
--
-- The analytics schema holds views over the app tables with every personal
-- field removed: no names, emails, GitHub logins, free-text profile fields
-- (skills included, since people type them), links, avatars, sessions or tokens. People appear only by their opaque user
-- id (person_id), so the Data teams can join and count without seeing who is
-- who.
--
-- ctp_data_reader is a NOLOGIN group role with SELECT on this schema and
-- nothing else. Ryan creates a login role per Data team in Neon and grants it
-- ctp_data_reader. The views run with their owner's rights (the default,
-- security_invoker off), so the reader needs no access to the app tables.
--
-- Prisma does not manage this schema (the datasource only covers public), so
-- it never shows up as drift. A later migration that adds a view here gets the
-- SELECT grant automatically (ALTER DEFAULT PRIVILEGES below), and the test in
-- lib/analytics/views.test.ts fails if a view exposes a personal column.

CREATE SCHEMA IF NOT EXISTS analytics;
COMMENT ON SCHEMA analytics IS 'Masked, read-only views for the Data teams. No personal fields. See docs/data-teams.md.';

CREATE VIEW analytics.people WITH (security_barrier) AS
SELECT
  u.id                           AS person_id,
  u.role                         AS role,
  u.status                       AS status,
  u."emailVerified"              AS email_verified,
  (u."githubLogin" IS NOT NULL)  AS has_github,
  u."createdAt"                  AS created_at
FROM public.users u;

CREATE VIEW analytics.profiles WITH (security_barrier) AS
SELECT
  p."userId"                                        AS person_id,
  p.visibility                                      AS visibility,
  cardinality(p.skills)                             AS skill_count,
  (coalesce(p.headline, '') <> '')                  AS has_headline,
  (coalesce(p.bio, '') <> '')                       AS has_bio,
  (p."avatarKey" IS NOT NULL)                       AS has_avatar,
  (coalesce(p."linkedinUrl", '') <> '')             AS has_linkedin,
  (coalesce(p."githubUrl", '') <> '')               AS has_github_link,
  (coalesce(p."websiteUrl", '') <> '')              AS has_website,
  p."createdAt"                                     AS created_at,
  p."updatedAt"                                     AS updated_at
FROM public.profiles p;

CREATE VIEW analytics.cohorts WITH (security_barrier) AS
SELECT
  c.id          AS cohort_id,
  c.slug        AS slug,
  c.name        AS cohort_name,
  c.season      AS season,
  c.year        AS year,
  c."startsOn"  AS starts_on,
  c."endsOn"    AS ends_on
FROM public.cohorts c;

CREATE VIEW analytics.cohort_memberships WITH (security_barrier) AS
SELECT
  m."userId"     AS person_id,
  m."cohortId"   AS cohort_id,
  m.role         AS role,
  m.track        AS track,
  m."createdAt"  AS created_at
FROM public.cohort_memberships m;

CREATE VIEW analytics.organizations WITH (security_barrier) AS
SELECT
  o.id    AS organization_id,
  o.slug  AS slug,
  o.name  AS organization_name,
  o.kind  AS kind
FROM public.organizations o;

CREATE VIEW analytics.organization_memberships WITH (security_barrier) AS
SELECT
  m."userId"          AS person_id,
  m."organizationId"  AS organization_id,
  m."createdAt"       AS created_at
FROM public.organization_memberships m;

-- Invitation funnel without the invitee: no email or GitHub login.
CREATE VIEW analytics.invitations WITH (security_barrier) AS
SELECT
  i.id                          AS invitation_id,
  i.role                        AS role,
  i."cohortId"                  AS cohort_id,
  i."organizationId"            AS organization_id,
  (i.email IS NOT NULL)         AS by_email,
  (i."githubLogin" IS NOT NULL) AS by_github,
  i."createdAt"                 AS created_at,
  i."expiresAt"                 AS expires_at,
  i."acceptedAt"                AS accepted_at,
  i."revokedAt"                 AS revoked_at
FROM public.invitations i;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ctp_data_reader') THEN
    CREATE ROLE ctp_data_reader NOLOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA analytics TO ctp_data_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA analytics TO ctp_data_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA analytics GRANT SELECT ON TABLES TO ctp_data_reader;
