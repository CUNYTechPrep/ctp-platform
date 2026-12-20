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
