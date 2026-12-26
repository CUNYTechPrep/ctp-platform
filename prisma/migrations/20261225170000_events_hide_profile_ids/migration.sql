-- A profile's id tells when the profile was made, to the millisecond, and
-- analytics.profiles shows that time next to its owner's person_id. So the id in
-- someone's own "viewed" event was enough to find whose person_id it is. Events now
-- have a code in its place. It's the same for every visit to one page, so the
-- pages can still be counted. Same columns as before.
CREATE OR REPLACE VIEW analytics.events WITH (security_barrier) AS
SELECT
  e.id             AS event_id,
  e.name           AS event_name,
  e.module         AS module,
  e."actorId"      AS person_id,
  e."subjectType"  AS subject_type,
  CASE
    WHEN e."subjectType" = 'profile'
     AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = e."subjectId" AND p."userId" = e."actorId")
    THEN NULL
    WHEN e."subjectType" = 'profile'
    THEN md5(e."subjectId")
    ELSE e."subjectId"
  END              AS subject_id,
  e.properties     AS properties,
  e."occurredAt"   AS occurred_at
FROM public.events e;
