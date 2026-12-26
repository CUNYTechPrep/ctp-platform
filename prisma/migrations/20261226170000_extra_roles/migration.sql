-- AlterTable
ALTER TABLE "users" ADD COLUMN     "extraRoles" "Role"[] DEFAULT ARRAY[]::"Role"[];

-- A person has a main role and any number of others. The main one isn't repeated, and
-- guests and recruiters have no account, so they aren't combined with anything.
ALTER TABLE "users" ADD CONSTRAINT "users_extraRoles_check" CHECK (
  NOT ("role" = ANY ("extraRoles"))
  AND NOT ("extraRoles" && ARRAY['GUEST', 'RECRUITER']::"Role"[])
  AND ("role" NOT IN ('GUEST', 'RECRUITER') OR cardinality("extraRoles") = 0)
);

-- Partners sign in only by email link, and fellows and staff only with GitHub. Someone
-- who was both would have no way in (lib/auth/policy.ts).
ALTER TABLE "users" ADD CONSTRAINT "users_roles_can_sign_in_check" CHECK (
  NOT (
    'EPL_PARTNER' = ANY (array_append("extraRoles", "role"))
    AND array_append("extraRoles", "role") && ARRAY['FELLOW', 'STAFF']::"Role"[]
  )
);

-- `role` stays the main role, so the queries people already have go on working.
CREATE OR REPLACE VIEW analytics.people WITH (security_barrier) AS
SELECT
  u.id                           AS person_id,
  u.role                         AS role,
  u.status                       AS status,
  u."emailVerified"              AS email_verified,
  (u."githubLogin" IS NOT NULL)  AS has_github,
  u."createdAt"                  AS created_at,
  array_prepend(u.role, u."extraRoles") AS roles
FROM public.users u;
