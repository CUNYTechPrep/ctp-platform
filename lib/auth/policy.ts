// Sign-in policy: which roles may use which sign-in method, and how a sign-in
// resolves to a role. Pure TypeScript (no Prisma, no Better Auth) so it can be
// unit tested. Enforcement happens in lib/auth/hooks.ts, which calls
// decideSignIn() at every entry point: magic-link request, magic-link verify,
// GitHub account create/link/sign-in, and session creation.
//
// Policy (PLAN.md, "Roles and sign-in policy"):
// - FELLOW, STAFF: GitHub only.
// - MENTOR, ALUMNI, INSTRUCTOR, TA: GitHub or magic link.
// - EPL_PARTNER: magic link only.
// - With several roles, a method has to be allowed by every one of them. So the
//   stricter role wins, and roles with no method in common can't go together.
// - An account without a role yet has no method. It gets a role from an invitation, or not at all.
// - Roles come from invitations. Anyone else is refused, unless they use GitHub
//   and the login is in BOOTSTRAP_STAFF_GITHUB_LOGINS, which makes them STAFF while
//   nobody on staff can sign in yet.
// - SUSPENDED and CLOSED users cannot sign in, whatever invitation or list they are on.

import { ROLE_LABELS, rolesOf, type Role } from "../roles";

export const AUTH_METHODS = ["github", "magic-link"] as const;
export type AuthMethod = (typeof AUTH_METHODS)[number];

const METHODS_BY_ROLE: Record<Role, readonly AuthMethod[]> = {
  FELLOW: ["github"],
  STAFF: ["github"],
  MENTOR: ["github", "magic-link"],
  ALUMNI: ["github", "magic-link"],
  EPL_PARTNER: ["magic-link"],
  // Often an alum or a mentor, who may have only ever used a link.
  INSTRUCTOR: ["github", "magic-link"],
  TA: ["github", "magic-link"],
};

export function allowedMethods(role: Role): readonly AuthMethod[] {
  return METHODS_BY_ROLE[role];
}

export function canSignIn(role: Role, method: AuthMethod): boolean {
  return METHODS_BY_ROLE[role].includes(method);
}

/** The methods that every one of these roles allows. */
export function methodsFor(roles: readonly Role[]): readonly AuthMethod[] {
  return AUTH_METHODS.filter((method) => roles.length > 0 && roles.every((role) => canSignIn(role, method)));
}

/** GitHub and email links. Whoever has used GitHub connects their authenticator app there first (authenticator.ts). */
export const canUseBoth = (roles: readonly Role[]) => methodsFor(roles).length === AUTH_METHODS.length;

/** Whether one person can have all of these roles: there has to be a way left to sign in. */
export const canCombine = (roles: readonly Role[]) => methodsFor(roles).length > 0;

/** How someone signs in, for the page about themselves. Null for a role without an account. */
export function signInWords(roles: readonly Role[], githubLogin: string | null, /** They have an authenticator app connected. Without one, only GitHub opens anything for someone who uses it. */ hasApp = true): string | null {
  const methods = methodsFor(roles).filter((method) => hasApp || method === "github" || !canUseBoth(roles));
  const github = methods.includes("github") ? `GitHub${githubLogin ? ` as ${githubLogin}` : ""}` : null;
  const link = methods.includes("magic-link") ? "a link we email you and a code from your app" : null;
  const ways = [github, link].filter((way) => way !== null);
  return ways.length > 0 ? `You sign in with ${ways.join(" or ")}.` : null;
}

export type UserStatus = "ACTIVE" | "SUSPENDED" | "CLOSED";

export type ExistingUser = { role: Role | null; extraRoles: readonly Role[]; status: UserStatus };

export type InvitationGrant = { id: string; role: Role };

/** Why a sign-in is refused. These codes are also the `error` values the sign-in page understands. */
export type RefusalReason = "account_suspended" | "account_closed" | "sign_in_method_not_allowed" | "sign_in_not_invited" | "app_needed_first" | "github_not_added" | "github_already_added";

/** Where the role of a successful sign-in came from. */
export type RoleSource = "existing" | "invitation" | "bootstrap";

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
  | { ok: false; reason: RefusalReason; /** The role that refuses the method, for the message. */ role: Role | null };

export type DecideInput = {
  method: AuthMethod;
  /** The stored user, or null for a person who has no account yet. */
  existing: ExistingUser | null;
  /** The open invitation that matches this person, if any. */
  invitation: InvitationGrant | null;
  /** True when the method is GitHub and the login is in BOOTSTRAP_STAFF_GITHUB_LOGINS, which still counts. */
  bootstrapStaff: boolean;
};

/**
 * Decides one sign-in. Order matters:
 * 1. A suspended or closed user is refused before anything else.
 * 2. A stored role is kept. Anyone else (a new person, or an account that has no
 *    role yet) takes the role from an invitation or from the
 *    bootstrap list (GitHub only). With neither, they are refused as not invited.
 * 3. The resolved role must allow the method, and so must every other role they have.
 */
export function decideSignIn(input: DecideInput): SignInDecision {
  const { method, existing, invitation, bootstrapStaff } = input;

  if (existing && existing.status !== "ACTIVE") {
    return { ok: false, reason: existing.status === "CLOSED" ? "account_closed" : "account_suspended", role: existing.role };
  }

  let role: Role;
  let roleSource: RoleSource;
  if (existing?.role) {
    role = existing.role;
    roleSource = "existing";
  } else if (invitation) {
    role = invitation.role;
    roleSource = "invitation";
  } else if (method === "github" && bootstrapStaff) {
    role = "STAFF";
    roleSource = "bootstrap";
  } else {
    return { ok: false, reason: "sign_in_not_invited", role: null };
  }

  const refusing = (roleSource === "existing" && existing ? rolesOf(existing) : [role]).find((each) => !canSignIn(each, method));
  if (refusing) return { ok: false, reason: "sign_in_method_not_allowed", role: refusing };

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
  account_closed: "This account is closed. Contact CTP staff if you think this is a mistake.",
  sign_in_method_not_allowed: "This account cannot sign in this way. Use the sign-in option that matches your role.",
  sign_in_not_invited:
    "You need an invitation to sign in. Use the email address or GitHub account that CTP staff invited, or ask them to invite you.",
  app_needed_first: "Email links don't work for you yet. Sign in with GitHub, then choose \"Set up an authenticator app\" on your profile.",
  github_not_added: "You sign in with an email link and a code from your app. To use GitHub too, ask CTP staff to reset your authenticator app first.",
  github_already_added: "Your account uses another GitHub account. Sign in with that one, or ask CTP staff.",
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
