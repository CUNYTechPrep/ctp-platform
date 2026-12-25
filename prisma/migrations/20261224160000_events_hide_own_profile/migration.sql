-- The masked events view told a Data team who a person_id is. Someone who opens a
-- classmate's page knows whose it is, and finds the profile's id in their own
-- "viewed" event. The classmate's "updated" event has the same profile id next to
-- the classmate's person_id. So an event about someone's own profile no longer
-- says which profile it is: person_id already says whose. Same columns as before.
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
    ELSE e."subjectId"
  END              AS subject_id,
  e.properties     AS properties,
  e."occurredAt"   AS occurred_at
FROM public.events e;
