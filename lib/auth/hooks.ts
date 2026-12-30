// Sign-in enforcement. Better Auth calls these from its hooks (see
// create-auth.ts). Each function takes its dependencies explicitly so tests can
// drive it with a simulated GitHub profile or a magic-link email against the
// local database.
//
// Entry points and what they do:
// - user.validateUserInfo (create-user, link-account, sign-in): refuses GitHub
//   and magic-link provisioning before any user or account row is written.
// - hooks.before on /sign-in/magic-link: rate limit, then refuse before any email is sent.
// - hooks.before on /magic-link/verify: refuse before the token is consumed, with a redirect.
// - databaseHooks.session.create.before: last check before a session exists.
// - databaseHooks.session.create.after: applies the role, accepts the invitation,
//   writes memberships and audit rows.
// - databaseHooks.user.update.before: githubLogin can only be written by the
//   OAuth callback, never by a client update.

import {
  REFUSAL_MESSAGES,
  decideSignIn,
  methodForProvider,
  methodNotAllowedMessage,
  normalizeEmail,
  normalizeLogin,
  type AuthMethod,
  type RefusalReason,
  type SignInDecision,
} from "./policy";
import { hasApp, needsAppFirst } from "./authenticator";
import { RATE_LIMIT_MESSAGE, SIGN_IN_BUSY_MESSAGE } from "./messages";
import type { Prisma } from "../../generated/prisma/client";
import { trackScope } from "../admin/audit-scopes";
import { teachingAudit, withTeaching } from "../admin/teaching-change";
import { NO_EXTRAS, storedExtras, teachingOf, type GrantExtras } from "../invitations/extras";
import { NO_TEACHING, sameTeaching } from "../teaching";
import { rolesOf, storedRoles, type Role } from "../roles";
import {
  MAGIC_LINK_EMAIL_RULE,
  MAGIC_LINK_IP_RULE,
  consumeRateLimit,
  hashKeyPart,
  networkOf,
  type KeyValueStore,
} from "./rate-limit";
import { invitationIdFromToken } from "./verification";
import { findClosedByLogin, findOpenInvitation, findUserByEmail, findUserById, gitHubIdsOf, staffCanSignIn, type Db, type Tx, type InvitationRow, type UserRow } from "./store";
import { buildEventRow } from "../events/record";
import { EVERY_STAFF_ACCESS } from "../permissions";
import { GRANT, SENDER, senderMayGive } from "../admin/scope";
import { writeAudit } from "../admin/write-audit";

export type HookDeps = {
  db: Db;
  /** Already normalised (lowercase) by parseLoginList. */
  bootstrapStaffLogins: readonly string[];
  /** Whether the platform has somebody on staff, which ends the bootstrap list. Tests that share a database set it. */
  hasStaff?: () => Promise<boolean>;
  now: () => Date;
};

export type Refusal = {
  /** Machine-readable code, used as the `error` value on redirects and as the error code in JSON responses. */
  code: string;
  /** Fixed, human-readable copy. Never includes account details beyond the role's method. */
  message: string;
  status: "FORBIDDEN" | "TOO_MANY_REQUESTS";
};

type Evaluation = {
  decision: SignInDecision;
  invitation: InvitationRow | null;
};

/** Context fields Better Auth gives endpoint hooks. Only what we read is typed. */
export type EndpointContext = {
  path?: string;
  params?: Record<string, string | undefined>;
  query?: { token?: unknown };
} | null;

/** Method for an endpoint that creates a session, or null for any other endpoint. */
export function methodFromEndpoint(ctx: EndpointContext): AuthMethod | null {
  const path = ctx?.path;
  if (!path) return null;
  if (path === "/magic-link/verify") return "magic-link";
  if (path === "/callback/:id" || path.startsWith("/callback/")) {
    const provider = ctx?.params?.id ?? path.slice("/callback/".length);
    return methodForProvider(provider);
  }
  return null;
}

/** The invitation whose link the person pressed, when that is how they are signing in. */
export function pressedInvitationId(ctx: EndpointContext): string | null {
  return ctx?.path === "/magic-link/verify" ? invitationIdFromToken(ctx.query?.token) : null;
}

/** Only the OAuth callback may write githubLogin. */
export function isOAuthCallback(ctx: EndpointContext): boolean {
  return typeof ctx?.path === "string" && ctx.path.startsWith("/callback/");
}

async function evaluateSignIn(
  deps: HookDeps,
  input: {
    method: AuthMethod;
    existing: UserRow | null;
    email: string | null;
    emailVerified: boolean;
    githubLogin: string | null;
    /** The numbers of their GitHub accounts, from GitHub itself. */
    githubIds: readonly string[];
    /** From an invitation's own link: this invitation counts, and no other for the same person. */
    invitationId?: string | null;
  },
): Promise<Evaluation> {
  // A magic link proves the email. A GitHub email only counts when GitHub says it is verified.
  const emailTrusted = input.email !== null && (input.method === "magic-link" || input.emailVerified);
  const githubLogin = input.method === "github" ? normalizeLogin(input.githubLogin) : null;
  const invitation = await findOpenInvitation(deps.db, {
    email: emailTrusted ? input.email : null,
    githubLogin,
    githubIds: input.method === "github" ? input.githubIds : [],
    now: deps.now(),
    invitationId: input.invitationId,
  });
  // The list is for the first person on staff. Once somebody is, it lets nobody in.
  const onBootstrapList = githubLogin !== null && deps.bootstrapStaffLogins.includes(githubLogin);
  const bootstrapStaff = onBootstrapList && !(await (deps.hasStaff ?? (() => staffCanSignIn(deps.db)))());
  const decision = decideSignIn({
    method: input.method,
    existing: input.existing ? { role: input.existing.role, extraRoles: input.existing.extraRoles, status: input.existing.status } : null,
    invitation: invitation ? { id: invitation.id, role: invitation.role } : null,
    bootstrapStaff,
  });
  return { decision, invitation };
}

function refusalFor(reason: RefusalReason, role: Role | null): Refusal {
  return {
    code: reason,
    message: reason === "sign_in_method_not_allowed" ? methodNotAllowedMessage(role) : REFUSAL_MESSAGES[reason],
    status: "FORBIDDEN",
  };
}

/** Policy for a magic-link sign-in to this email. Used by the request and by the verify pre-check. */
export async function screenMagicLinkEmail(deps: HookDeps, email: string, invitationId: string | null = null, /** They have the link and opened it. Before that nobody is told, or the sign-in page would say who has an account. */ opened = false): Promise<Refusal | null> {
  const normal = normalizeEmail(email);
  if (!normal) return { code: "sign_in_not_invited", message: REFUSAL_MESSAGES.sign_in_not_invited, status: "FORBIDDEN" };
  const existing = await findUserByEmail(deps.db, normal);
  const { decision } = await evaluateSignIn(deps, {
    method: "magic-link",
    existing,
    email: normal,
    emailVerified: true,
    githubLogin: null,
    githubIds: [],
    invitationId,
  });
  if (!decision.ok) return refusalFor(decision.reason, decision.role);
  return opened && existing && (await needsAppFirst(deps.db, existing.id, rolesAfter(existing, decision.role))) ? refusalFor("app_needed_first", null) : null;
}

/** Their roles, or the one they're about to get. */
const rolesAfter = (user: UserRow, role: Role) => (user.role ? rolesOf({ role: user.role, extraRoles: user.extraRoles }) : [role]);

const overLimit = ({ busy }: { busy?: true }): Refusal =>
  busy
    ? { code: "sign_in_busy", message: SIGN_IN_BUSY_MESSAGE, status: "TOO_MANY_REQUESTS" }
    : { code: "rate_limited", message: RATE_LIMIT_MESSAGE, status: "TOO_MANY_REQUESTS" };

/**
 * Magic-link request. Rate limits per email and (when Cloudflare supplies it) per
 * network, then applies the policy. A refused request sends no email.
 */
export async function screenMagicLinkRequest(
  deps: HookDeps,
  store: KeyValueStore,
  input: { email: string; clientIp: string | null },
): Promise<Refusal | null> {
  const email = normalizeEmail(input.email);
  if (!email) return null; // Let the endpoint's schema validation report the bad input.

  // The source IP is checked first. A client that is over its IP limit is refused
  // before it can debit the per-address allowance of someone else's email.
  if (input.clientIp) {
    const ipLimit = await consumeRateLimit(store, `rl:magic-link:ip:${await hashKeyPart(networkOf(input.clientIp))}`, MAGIC_LINK_IP_RULE);
    if (!ipLimit.allowed) return overLimit(ipLimit);
  }
  const emailLimit = await consumeRateLimit(store, `rl:magic-link:email:${await hashKeyPart(email)}`, MAGIC_LINK_EMAIL_RULE);
  if (!emailLimit.allowed) return overLimit(emailLimit);
  return screenMagicLinkEmail(deps, email);
}

/** Better Auth's validateUserInfo gate. Returns an error object to refuse, or nothing to allow. */
export async function validateUserInfoHook(
  deps: HookDeps,
  data: {
    user: { id?: unknown; email?: unknown; emailVerified?: unknown };
    source: {
      action: string;
      method: string;
      oauth?: { providerId: string; profile?: Record<string, unknown> | undefined } | undefined;
    };
  },
): Promise<{ error: RefusalReason; errorDescription: string } | undefined> {
  const { source } = data;
  const method: AuthMethod | null =
    source.method === "magic-link" ? "magic-link" : source.method === "oauth" ? methodForProvider(source.oauth?.providerId ?? "") : null;
  if (!method) {
    return { error: "sign_in_method_not_allowed", errorDescription: REFUSAL_MESSAGES.sign_in_method_not_allowed };
  }

  const email = normalizeEmail(data.user.email);
  const userId = typeof data.user.id === "string" ? data.user.id : null;
  const profileLogin = method === "github" ? source.oauth?.profile?.login : undefined;
  const githubLogin = normalizeLogin(profileLogin);
  const profileId = method === "github" ? source.oauth?.profile?.id : undefined;
  const githubIds = typeof profileId === "number" || typeof profileId === "string" ? [String(profileId)] : [];
  const emailVerified = method === "magic-link" ? true : data.user.emailVerified === true;

  const found = userId
    ? await findUserById(deps.db, userId)
    : email
      ? await findUserByEmail(deps.db, email)
      : null;
  const existing = found ?? (githubLogin ? await findClosedByLogin(deps.db, githubLogin) : null);
  const { decision } = await evaluateSignIn(deps, { method, existing, email, emailVerified, githubLogin, githubIds });
  if (decision.ok && source.action === "link-account" && existing) {
    // Someone has one GitHub account here, or an app for the codes.
    const reason = (await gitHubIdsOf(deps.db, existing.id)).length > 0 ? "github_already_added" : (await hasApp(deps.db, existing.id)) ? "github_not_added" : null;
    if (reason) return { error: reason, errorDescription: REFUSAL_MESSAGES[reason] };
  }
  if (decision.ok) return undefined;
  return { error: decision.reason, errorDescription: REFUSAL_MESSAGES[decision.reason] };
}

// The session hooks don't get the GitHub profile. They use the numbers of the
// person's linked GitHub accounts, which Better Auth stores before the session.
// The stored login can be out of date, and only matches invitations with no number.

/** Session creation check for an existing or newly created user. */
export async function screenSessionCreate(
  deps: HookDeps,
  input: { userId: string; method: AuthMethod; invitationId?: string | null },
): Promise<Refusal | null> {
  const user = await findUserById(deps.db, input.userId);
  if (!user) {
    // Fail closed: a session for a missing user is a bug, not a sign-in to allow.
    throw new Error("session created for an unknown user");
  }
  const { decision } = await evaluateSignIn(deps, {
    method: input.method,
    existing: user,
    email: user.email,
    emailVerified: user.emailVerified,
    githubLogin: user.githubLogin,
    githubIds: await gitHubIdsOf(deps.db, user.id),
    invitationId: input.invitationId,
  });
  if (!decision.ok) return refusalFor(decision.reason, decision.role);
  return input.method === "magic-link" && (await needsAppFirst(deps.db, user.id, rolesAfter(user, decision.role))) ? refusalFor("app_needed_first", null) : null;
}

/** Raised inside the grant transaction when a conditional write finds the state has moved on. Rolls the transaction back. */
class GrantConflict extends Error {}

type GrantAttemptInput = {
  user: UserRow;
  decision: Extract<SignInDecision, { ok: true }>;
  invitation: InvitationRow | null;
  userId: string;
  method: AuthMethod;
  sessionId: string;
};

/** The staff roles, permissions and tracks an invitation came with. The account had no role until now, so nothing it may still have stored counts. */
async function saveExtras(tx: Tx, userId: string, role: Role, extras: GrantExtras): Promise<void> {
  const by = { actorId: userId, targetType: "user", targetId: userId };
  if (role === "STAFF") {
    const { staffRoles, extraPermissions } = extras;
    await tx.staffAccess.upsert({ where: { userId }, update: { staffRoles, extraPermissions }, create: { userId, staffRoles, extraPermissions } });
    if (staffRoles.length + extraPermissions.length > 0) await writeAudit(tx, { ...by, action: "user.staff_access_changed", metadata: { from: [], to: [...staffRoles, ...extraPermissions], source: "invitation" } });
  }
  const teaching = teachingOf(extras);
  if (sameTeaching(teaching, NO_TEACHING)) return;
  const tracks = { instructor: teaching.INSTRUCTOR, ta: teaching.TA };
  await tx.teachingTracks.upsert({ where: { userId }, update: tracks, create: { userId, ...tracks } });
  await writeAudit(tx, teachingAudit({ actorId: userId, userId, from: NO_TEACHING, to: teaching, source: "invitation" }), [...extras.instructorTracks, ...extras.taTracks].map(trackScope));
}

/**
 * One grant attempt, in a single transaction. Returns false when a conditional
 * write lost a race, so the caller can re-read and decide again.
 * - The invitation is claimed only while it is still open, and not expired at claim time.
 * - The role changes only while the stored role is still the one the decision saw (none for a new person).
 *   This is the first-grant rule. Two sign-ins cannot each take a different invitation.
 * - A role change retires the person's other sessions, so an earlier session
 *   does not satisfy the new role's checks. The session being created is kept.
 */
async function attemptGrant(deps: HookDeps, input: GrantAttemptInput): Promise<boolean> {
  const { user, decision, invitation } = input;
  try {
    await deps.db.$transaction(async (tx) => {
      let claimed = false;
      let sent: Prisma.InvitationGetPayload<{ select: typeof GRANT & { invitedBy: typeof SENDER } }> | null = null;
      if (decision.invitationId && invitation) {
        // Changes to staff wait until this is done, and this waits for them. Two sign-ins don't wait for each other.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtext('staff-access'))::text`;
        sent = await tx.invitation.findUnique({ where: { id: invitation.id }, select: { ...GRANT, invitedBy: SENDER } });
        if (!sent || !senderMayGive(sent)) throw new GrantConflict("sender");
        // The clock is read here, at claim time. An invitation that expired after the screen must not be claimed.
        const claimAt = deps.now();
        const claim = await tx.invitation.updateMany({
          where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: claimAt } },
          data: { acceptedAt: claimAt, acceptedById: input.userId },
        });
        if (claim.count !== 1) throw new GrantConflict("invitation");
        claimed = true;
      }

      if (decision.changesRole) {
        // What goes with the role, as it is at this moment: it can be changed until now.
        const extras = decision.roleSource === "invitation" && sent ? storedExtras(sent) : NO_EXTRAS;
        const stored = storedRoles(withTeaching([decision.role], teachingOf(extras)));
        const updated = await tx.user.updateMany({ where: { id: user.id, role: user.role }, data: stored });
        if (updated.count !== 1) throw new GrantConflict("role");
        // The first staff can do everything, or nobody could give out staff roles.
        if (decision.roleSource === "bootstrap") await tx.staffAccess.upsert({ where: { userId: user.id }, update: EVERY_STAFF_ACCESS, create: { userId: user.id, ...EVERY_STAFF_ACCESS } });
        await writeAudit(tx, {
          actorId: decision.roleSource === "invitation" ? input.userId : null,
          action: "user.role_changed",
          targetType: "user",
          targetId: input.userId,
          metadata: { from: user.role, to: rolesOf(stored).length > 1 ? rolesOf(stored) : decision.role, source: decision.roleSource, method: input.method },
        });
        if (decision.roleSource === "invitation") await saveExtras(tx, input.userId, decision.role, extras);
        await tx.session.deleteMany({ where: { userId: input.userId, id: { not: input.sessionId } } });
      }

      if (claimed && invitation) {
        // An invitation from before partners had their own list could still have a cohort.
        if (invitation.cohortId && decision.role !== "EPL_PARTNER") {
          await tx.cohortMembership.upsert({
            where: { userId_cohortId: { userId: input.userId, cohortId: invitation.cohortId } },
            update: { role: decision.role },
            create: { userId: input.userId, cohortId: invitation.cohortId, role: decision.role },
          });
        }
        if (invitation.organizationId) {
          await tx.organizationMembership.upsert({
            where: { userId_organizationId: { userId: input.userId, organizationId: invitation.organizationId } },
            update: {},
            create: { userId: input.userId, organizationId: invitation.organizationId },
          });
        }
        await writeAudit(tx, {
          actorId: input.userId,
          action: "invitation.accepted",
          targetType: "invitation",
          targetId: invitation.id,
          metadata: {
            userId: input.userId,
            role: decision.role,
            method: input.method,
            cohortId: invitation.cohortId,
            organizationId: invitation.organizationId,
          },
        });
        // Same transaction as the claim, so the event exists exactly when the invitation was used.
        await tx.event.create({
          data: buildEventRow("core.invitation.accepted", {
            actorId: input.userId,
            subjectId: invitation.id,
            properties: { role: decision.role },
          }),
        });
      }
    });
    return true;
  } catch (error) {
    if (error instanceof GrantConflict) return false;
    throw error;
  }
}

/**
 * Applies a successful sign-in's grant once the session exists. Returns a refusal
 * when the sign-in must not proceed (the caller removes the provisional session),
 * or null when it may.
 *
 * If a conditional write loses a race, the user and invitations are read again and
 * the policy is decided again. A concurrent sign-in may have legitimately granted
 * the role. Two attempts are allowed; if both lose, the sign-in is refused.
 */
export async function applySignInGrant(
  deps: HookDeps,
  input: { userId: string; method: AuthMethod; sessionId: string; invitationId?: string | null },
): Promise<Refusal | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const user = await findUserById(deps.db, input.userId);
    if (!user) return null;
    const { decision, invitation } = await evaluateSignIn(deps, {
      method: input.method,
      existing: user,
      email: user.email,
      emailVerified: user.emailVerified,
      githubLogin: user.githubLogin,
      githubIds: await gitHubIdsOf(deps.db, user.id),
      invitationId: input.invitationId,
    });
    if (!decision.ok) return refusalFor(decision.reason, decision.role);
    if (!decision.changesRole && !decision.invitationId) return null;

    const granted = await attemptGrant(deps, { user, decision, invitation, userId: input.userId, method: input.method, sessionId: input.sessionId });
    if (granted) return null;
  }
  return refusalFor("sign_in_not_invited", null);
}
