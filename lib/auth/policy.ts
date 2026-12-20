// Sign-in policy: which roles may use which sign-in method, and how a sign-in
// resolves to a role. Pure TypeScript (no Prisma, no Better Auth) so it can be
// unit tested. Enforcement happens in lib/auth/hooks.ts, which calls
// decideSignIn() at every entry point: magic-link request, magic-link verify,
// GitHub account create/link/sign-in, and session creation.
//
// Policy (PLAN.md, "Roles and sign-in policy"):
// - FELLOW, STAFF: GitHub only.
// - MENTOR, ALUMNI: GitHub or magic link.
// - RECRUITER, EPL_PARTNER, GUEST: magic link only.
// - Roles come from invitations. An uninvited magic-link sign-in is a GUEST.
//   An uninvited GitHub sign-in is refused unless the login is in
//   BOOTSTRAP_STAFF_GITHUB_LOGINS, which makes it STAFF.
// - SUSPENDED users cannot sign in.

import { ROLE_LABELS, type Role } from "../roles";

export const AUTH_METHODS = ["github", "magic-link"] as const;
export type AuthMethod = (typeof AUTH_METHODS)[number];

const METHODS_BY_ROLE: Record<Role, readonly AuthMethod[]> = {
  FELLOW: ["github"],
  STAFF: ["github"],
  MENTOR: ["github", "magic-link"],
  ALUMNI: ["github", "magic-link"],
  RECRUITER: ["magic-link"],
  EPL_PARTNER: ["magic-link"],
  GUEST: ["magic-link"],
};

export function allowedMethods(role: Role): readonly AuthMethod[] {
  return METHODS_BY_ROLE[role];
}

export function canSignIn(role: Role, method: AuthMethod): boolean {
  return METHODS_BY_ROLE[role].includes(method);
}

export type UserStatus = "ACTIVE" | "SUSPENDED";

export type ExistingUser = { role: Role; status: UserStatus };

export type InvitationGrant = { id: string; role: Role };

/** Why a sign-in is refused. These codes are also the `error` values the sign-in page understands. */
export type RefusalReason = "account_suspended" | "sign_in_method_not_allowed" | "sign_in_not_invited";

/** Where the role of a successful sign-in came from. */
export type RoleSource = "existing" | "invitation" | "bootstrap" | "guest";

export type SignInDecision =
  | {
      ok: true;
      role: Role;
      roleSource: RoleSource;
      /** Set only when the role comes from an invitation that must be accepted. */
      invitationId: string | null;
      /** True when the stored role differs from the resolved role (or there is no stored role yet). */
      changesRole: boolean;
    }
  | { ok: false; reason: RefusalReason; role: Role | null };

export type DecideInput = {
  method: AuthMethod;
  /** The stored user, or null for a person who has no account yet. */
  existing: ExistingUser | null;
  /** The open invitation that matches this person, if any. */
  invitation: InvitationGrant | null;
  /** True when the method is GitHub and the login is in BOOTSTRAP_STAFF_GITHUB_LOGINS. */
  bootstrapStaff: boolean;
};

/**
 * Decides one sign-in. Order matters:
 * 1. A suspended user is refused before anything else.
 * 2. A stored role other than GUEST is kept. A GUEST (no role yet) takes the role
 *    from an invitation, from the bootstrap list (GitHub only), or stays GUEST
 *    (magic link only). A GitHub sign-in with no grant is refused as not invited.
 * 3. The resolved role must allow the method.
 */
export function decideSignIn(input: DecideInput): SignInDecision {
  const { method, existing, invitation, bootstrapStaff } = input;

  if (existing?.status === "SUSPENDED") {
    return { ok: false, reason: "account_suspended", role: existing.role };
  }

  let role: Role;
  let roleSource: RoleSource;
  if (existing && existing.role !== "GUEST") {
    role = existing.role;
    roleSource = "existing";
  } else if (invitation) {
    role = invitation.role;
    roleSource = "invitation";
  } else if (method === "github") {
    if (!bootstrapStaff) {
      return { ok: false, reason: "sign_in_not_invited", role: null };
    }
    role = "STAFF";
    roleSource = "bootstrap";
  } else {
    role = "GUEST";
    roleSource = "guest";
  }

  if (!canSignIn(role, method)) {
    return { ok: false, reason: "sign_in_method_not_allowed", role };
  }

  return {
    ok: true,
    role,
    roleSource,
    invitationId: roleSource === "invitation" && invitation ? invitation.id : null,
    changesRole: existing === null || existing.role !== role,
  };
}

/**
 * Role for a person with no stored account yet. Pure wrapper around decideSignIn:
 * the caller looks up the invitation (by email or GitHub login) and passes it in.
 */
export function resolveRoleForNewUser(input: {
  method: AuthMethod;
  githubLogin: string | null;
  invitation: InvitationGrant | null;
  bootstrapLogins: readonly string[];
}): SignInDecision {
  const login = normalizeLogin(input.githubLogin);
  const bootstrap = input.bootstrapLogins.map(normalizeLogin);
  return decideSignIn({
    method: input.method,
    existing: null,
    invitation: input.invitation,
    bootstrapStaff: input.method === "github" && login !== null && bootstrap.includes(login),
  });
}

/** Maps a Better Auth social provider id to a policy method. Only GitHub is enabled. */
export function methodForProvider(providerId: string): AuthMethod | null {
  return providerId === "github" ? "github" : null;
}

/** Lowercase, trimmed email, or null when blank. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed === "" ? null : trimmed;
}

/** Lowercase, trimmed GitHub login, or null when blank. */
export function normalizeLogin(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed === "" ? null : trimmed;
}

/** Parses a comma-separated list of GitHub logins (BOOTSTRAP_STAFF_GITHUB_LOGINS). Lowercased, deduplicated. */
export function parseLoginList(value: string | undefined): string[] {
  if (!value) return [];
  const logins = value
    .split(",")
    .map((item) => normalizeLogin(item))
    .filter((item): item is string => item !== null);
  return [...new Set(logins)];
}

/** Fixed copy for each refusal, shown on the sign-in page and returned by the API. */
export const REFUSAL_MESSAGES: Record<RefusalReason, string> = {
  account_suspended: "This account is suspended. Contact CTP staff if you think this is a mistake.",
  sign_in_method_not_allowed: "This account cannot sign in this way. Use the sign-in option that matches your role.",
  sign_in_not_invited:
    "GitHub sign-in is for invited fellows, staff, mentors and alumni. Ask CTP staff for an invitation, or use an email sign-in link.",
};

/**
 * Message for a refused sign-in method when the role is known. Tells the person
 * which method their role uses, for example "Fellow accounts sign in with GitHub."
 */
export function methodNotAllowedMessage(role: Role | null): string {
  if (role === null) return REFUSAL_MESSAGES.sign_in_method_not_allowed;
  const methods = allowedMethods(role);
  const label = ROLE_LABELS[role];
  if (methods.length === 1 && methods[0] === "github") {
    return `${label} accounts sign in with GitHub. Use the GitHub option instead.`;
  }
  if (methods.length === 1 && methods[0] === "magic-link") {
    return `${label} accounts sign in with an email link. Use the email option instead.`;
  }
  return REFUSAL_MESSAGES.sign_in_method_not_allowed;
}
