-- What people did and what they filled in is there as counts now, and no longer next to a
-- person_id (docs/data-teams.md). Times are days, and no row has the id of an event, a
-- profile or an invitation. No table changes, and no data goes.

DROP VIEW analytics.events;
DROP VIEW analytics.profiles;
DROP VIEW analytics.people;
DROP VIEW analytics.cohort_memberships;
DROP VIEW analytics.organization_memberships;
DROP VIEW analytics.invitations;
DROP VIEW analytics.experiment_assignments;

-- Everyone but the accounts that staff removed. The two role columns are as they were.
CREATE VIEW analytics.people WITH (security_barrier) AS
SELECT
  u.id                                   AS person_id,
  u.role                                 AS role,
  array_prepend(u.role, u."extraRoles")  AS roles,
  u."emailVerified"                      AS email_verified,
  (u."githubLogin" IS NOT NULL)          AS has_github,
  u."createdAt"::date                    AS joined_on
FROM public.users u
WHERE u.status::text <> 'CLOSED';

CREATE VIEW analytics.cohort_memberships WITH (security_barrier) AS
SELECT
  m."userId"           AS person_id,
  m."cohortId"         AS cohort_id,
  m.role               AS role,
  m.track              AS track,
  m."createdAt"::date  AS joined_on
FROM public.cohort_memberships m;

CREATE VIEW analytics.organization_memberships WITH (security_barrier) AS
SELECT
  m."userId"           AS person_id,
  m."organizationId"   AS organization_id,
  m."createdAt"::date  AS joined_on
FROM public.organization_memberships m;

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

CREATE VIEW analytics.experiment_assignments WITH (security_barrier) AS
SELECT
  a."experimentKey"         AS experiment_key,
  a."unitType"              AS unit_type,
  a."unitId"                AS unit_id,
  a.variant                 AS variant,
  a."assignedAt"::date      AS assigned_on,
  a."firstExposedAt"::date  AS first_exposed_on
FROM public.experiment_assignments a;

-- How often each thing happened on a day, by the main role of whoever did it.
-- The role is empty for visitors who aren't signed in.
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

-- How many people of a cohort filled in each part of their profile. A group of fewer
-- than five isn't there.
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

-- What people did in the days after they first met an experiment, for each variant. Only
-- people whose days are over count. A variant with fewer than five of them isn't there.
CREATE VIEW analytics.experiment_results WITH (security_barrier) AS
WITH each_person AS (
  SELECT
    a."experimentKey" AS experiment_key,
    a.variant         AS variant,
    w.days            AS days,
    n.name            AS event_name,
    count(e.id)       AS events
  FROM public.experiment_assignments a
  CROSS JOIN (VALUES (7), (14), (28)) AS w (days)
  CROSS JOIN (SELECT DISTINCT name FROM public.events WHERE "actorId" IS NOT NULL) n
  LEFT JOIN public.events e
    ON e."actorId" = a."unitId"
   AND e.name = n.name
   AND e."occurredAt" > a."firstExposedAt"
   AND e."occurredAt" < a."firstExposedAt" + make_interval(days => w.days)
  WHERE a."unitType" = 'PERSON'
    AND a."firstExposedAt" <= (now() AT TIME ZONE 'UTC') - make_interval(days => w.days)
  GROUP BY 1, 2, 3, 4, a."unitId"
)
SELECT
  experiment_key,
  variant,
  event_name,
  days,
  count(*)                            AS people,
  count(*) FILTER (WHERE events > 0)  AS people_with_event,
  round(avg(events), 4)               AS mean_events,
  round(stddev_samp(events), 4)       AS sd_events
FROM each_person
GROUP BY 1, 2, 3, 4
HAVING count(*) >= 5;

GRANT SELECT ON ALL TABLES IN SCHEMA analytics TO ctp_data_reader;
