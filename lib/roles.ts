// Role names and labels shared by the UI now and by the Prisma schema later.
// Plain TypeScript on purpose: no Prisma import here. The schema step should
// map its Role enum onto this union, so the two cannot drift silently.

export const ROLES = [
  "FELLOW",
  "MENTOR",
  "ALUMNI",
  "STAFF",
  "EPL_PARTNER",
  "INSTRUCTOR",
  "TA",
] as const;

export type Role = (typeof ROLES)[number];

/** The order people's roles are kept and shown in. The first one is `users.role`, and the rest are `users.extraRoles`. */
const MAIN_FIRST: readonly Role[] = ["STAFF", "INSTRUCTOR", "FELLOW", "TA", "ALUMNI", "MENTOR", "EPL_PARTNER"];

/** How a person's roles are stored. The main one is null until they have a role. */
export type StoredRoles = { role: Role | null; extraRoles: Role[] };

/** Every role a person has, and none for an account without a role yet. Use this and not `role` on its own to decide what they may open. */
export const rolesOf = ({ role, extraRoles }: { role: Role | null; extraRoles: readonly Role[] }): Role[] => (role ? [role, ...extraRoles] : []);

export function storedRoles(roles: readonly Role[]): { role: Role; extraRoles: Role[] } {
  const [role, ...extraRoles] = MAIN_FIRST.filter((each) => roles.includes(each));
  if (!role) throw new Error("everyone needs at least one role");
  return { role, extraRoles };
}

/** A database filter for the people who have this role, as their main one or as another. */
export const hasRole = (role: Role) => ({ OR: [{ role }, { extraRoles: { has: role } }] });

export const ROLE_LABELS: Record<Role, string> = {
  FELLOW: "Fellow",
  MENTOR: "Mentor",
  ALUMNI: "Alumni",
  STAFF: "Staff",
  EPL_PARTNER: "EPL Partner",
  INSTRUCTOR: "Instructor",
  TA: "TA",
};

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

/** "Alumni", or "Alumni and Mentor". */
export const rolesInWords = (roles: readonly Role[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(roles.map((role) => ROLE_LABELS[role]));
