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

/** The order people's roles are kept and shown in. The first one is `users.role`, and the rest are `users.extraRoles`. */
const MAIN_FIRST: readonly Role[] = ["STAFF", "FELLOW", "ALUMNI", "MENTOR", "EPL_PARTNER", "RECRUITER", "GUEST"];

/** How a person's roles are stored. Never empty: everyone has a main role. */
export type StoredRoles = { role: Role; extraRoles: Role[] };

/** Every role a person has. Use this and not `role` on its own to decide what they may open. */
export const rolesOf = ({ role, extraRoles }: { role: Role; extraRoles: readonly Role[] }): Role[] => [role, ...extraRoles];

export function storedRoles(roles: readonly Role[]): StoredRoles {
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
  RECRUITER: "Recruiter",
  EPL_PARTNER: "EPL Partner",
  GUEST: "Guest",
};

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

/** "Alumni", or "Alumni and Mentor". */
export const rolesInWords = (roles: readonly Role[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(roles.map((role) => ROLE_LABELS[role]));
