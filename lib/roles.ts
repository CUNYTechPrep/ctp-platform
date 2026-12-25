// Role names and labels shared by the UI now and by the Prisma schema later.
// Plain TypeScript on purpose: no Prisma import here. The schema step should
// map its Role enum onto this union, so the two cannot drift silently.

export const ROLES = [
  "FELLOW",
  "MENTOR",
  "ALUMNI",
  "STAFF",
  "RECRUITER",
  "EPL_PARTNER",
  "GUEST",
] as const;

export type Role = (typeof ROLES)[number];

/**
 * Roles that come with an account. Recruiters and guests look at the public
 * pages and have none, so nobody can be invited or sign in as one. The two stay
 * in ROLES because the database has them.
 */
export const ACCOUNT_ROLES = ["FELLOW", "MENTOR", "ALUMNI", "STAFF", "EPL_PARTNER"] as const satisfies readonly Role[];

export type AccountRole = (typeof ACCOUNT_ROLES)[number];

export function canHaveAccount(role: Role): role is AccountRole {
  return (ACCOUNT_ROLES as readonly Role[]).includes(role);
}

export const ROLE_LABELS: Record<Role, string> = {
  FELLOW: "Fellow",
  MENTOR: "Mentor",
  ALUMNI: "Alumni",
  STAFF: "Staff",
  RECRUITER: "Recruiter",
  EPL_PARTNER: "EPL Partner",
  GUEST: "Guest",
};

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}
