// Better Auth instance for one request. Built per request because the Prisma
// client is per request (lib/db.ts). Do not cache it at module scope.
//
// Sign-in methods: GitHub (social provider) and magic link (plugin). Policy is
// in policy.ts and enforced in hooks.ts. This file only wires the hooks in.

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { captcha } from "better-auth/plugins/captcha";
import { magicLink } from "better-auth/plugins/magic-link";

import { createCloudflareMailer, createDevMailer, createUnconfiguredMailer, magicLinkMessage, MailerError, type Mailer } from "../email";
import { CODE_MINUTES, SESSION_SECONDS } from "./authenticator";
import { type AuthConfig } from "./config";
import {
  applySignInGrant,
  isOAuthCallback,
  methodFromEndpoint,
  pressedInvitationId,
  screenMagicLinkEmail,
  screenMagicLinkRequest,
  screenSessionCreate,
  validateUserInfoHook,
  type HookDeps,
} from "./hooks";
import { recordEventSafely } from "../events/record";
import { nameFromGitHub } from "../profiles/name";
import { emailFailureRefusal } from "./messages";
import { normalizeLogin, REFUSAL_MESSAGES } from "./policy";
import { isRole } from "../roles";
import { safeNextPath } from "./redirect";
import { lastEnd } from "./session-length";
import { signInLinkUrl } from "./sign-in-link";
import { fallbackRateStore, type KeyValueStore } from "./rate-limit";
import { type Db } from "./store";
import { invitationIdFromToken, readVerificationEmail } from "./verification";
import { logError } from "../observability/log";

export type CreateAuthOptions = {
  db: Db;
  config: AuthConfig;
  /** AUTH_KV in the Worker. Null in Node, where the in-memory fallback is used. */
  kv: KeyValueStore | null;
  /** Overrides the mailer chosen from config. Tests use this to capture links. */
  mailer?: Mailer;
  /**
   * Also takes requests from the address that the app was opened at, whatever it is, such as
   * http://my-computer:8787. Only while the platform runs on your own computer (localSignInOn).
   */
  openedAtAnyAddress?: boolean;
  /** Sessions end this long after signing in, and a visit doesn't move that. Otherwise it's a week after someone was here last. */
  endsAfterHours?: number;
  now?: () => Date;
  /** Tests that share a database say here whether somebody is on staff (HookDeps). */
  hasStaff?: () => Promise<boolean>;
};

const MAGIC_LINK_TTL_SECONDS = 15 * 60;

/**
 * Better Auth's own paths that a suspended person may still reach: the ways in,
 * which have checks of their own, and the way out. Every other one is for a
 * person with a session, so a path that a new version adds is closed to them too.
 */
const OPEN_WHEN_SUSPENDED = new Set(["/sign-in/magic-link", "/magic-link/verify", "/sign-in/social", "/callback/:id", "/sign-out", "/get-session", "/error", "/ok"]);

const isSuspended = (session: unknown) => {
  const status = (session as { user?: { status?: unknown } } | null | undefined)?.user?.status;
  return status !== undefined && status !== "ACTIVE";
};

/** Came in with an email link, and hasn't typed a code yet. The same paths are open to them as to a suspended person. */
const isWaiting = (session: unknown) => {
  const found = (session as { session?: { needsCode?: unknown } } | null | undefined)?.session;
  return found !== undefined && found?.needsCode !== false;
};

export function mailerFor(config: AuthConfig, kv: KeyValueStore | null): Mailer {
  switch (config.mailer.kind) {
    case "cloudflare":
      return createCloudflareMailer({ binding: config.mailer.binding, from: config.mailer.from });
    case "dev-outbox":
      return createDevMailer({ store: kv });
    case "none":
      return createUnconfiguredMailer();
  }
}

/**
 * Turns a failed send into an APIError the sign-in page shows as is. Logs the
 * failure kind and provider code only, never the address or the link.
 */
export function magicLinkSendError(error: unknown): APIError {
  const mailError = error instanceof MailerError ? error : new MailerError("failed", null);
  logError("auth.email.not_sent", { failure: mailError.failure }, mailError);
  const refusal = emailFailureRefusal(mailError.failure);
  return new APIError(refusal.status, { code: refusal.code, message: refusal.message });
}

const GIVES_BACK = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "create", "update", "upsert", "delete"]);
/**
 * Better Auth reads whole accounts, and has no way to name a field. So its own queries on them ask for the email. It's the
 * same connection, and nobody else gets this client. Sessions, sign-in accounts and links have no fields that are left out.
 * Keep `advanced.database.joins` off: it reads the account through its session, and that comes without the email.
 */
const withEmails = (db: Db) =>
  db.$extends({
    query: {
      user: {
        $allOperations: ({ args, operation, query }) => query(GIVES_BACK.has(operation) && !("select" in args && args.select) ? ({ ...args, omit: { email: false } } as typeof args) : args),
      },
    },
  });

export function createAuth(options: CreateAuthOptions) {
  const { db, config } = options;
  const now = options.now ?? (() => new Date());
  const deps: HookDeps = {
    db,
    bootstrapStaffLogins: config.bootstrapStaffLogins,
    hasStaff: options.hasStaff,
    now,
  };
  const rateStore = options.kv ?? fallbackRateStore();
  const mailer = options.mailer ?? mailerFor(config, options.kv);

  const github = config.github
    ? {
        github: {
          clientId: config.github.clientId,
          clientSecret: config.github.clientSecret,
          // The login is stored lowercase. Better Auth drops fields that are not
          // input: true, so githubLogin is input: true and guarded in databaseHooks.
          mapProfileToUser: (profile: { login?: unknown }) => ({ githubLogin: normalizeLogin(profile.login) }),
        },
      }
    : {};

  return betterAuth({
    baseURL: config.baseURL,
    secret: config.secret,
    basePath: "/api/auth",
    // The page and this request still have to share one address, so no other site gets in.
    ...(options.openedAtAnyAddress ? { trustedOrigins: (request?: Request) => (request ? [new URL(request.url).origin] : []) } : {}),
    database: prismaAdapter(withEmails(db), { provider: "postgresql" }),
    socialProviders: github,
    session: {
      expiresIn: options.endsAfterHours === undefined ? SESSION_SECONDS : options.endsAfterHours * 60 * 60,
      disableSessionRefresh: options.endsAfterHours !== undefined,
      // Opens nothing unless something says that no code is needed.
      additionalFields: { needsCode: { type: "boolean", required: false, input: false, defaultValue: true } },
    },
    plugins: [
      // Runs before our hooks, so a request without the check counts toward no limit.
      ...(config.turnstile ? [captcha({ provider: "cloudflare-turnstile", secretKey: config.turnstile.secretKey, endpoints: ["/sign-in/magic-link"] })] : []),
      magicLink({
        expiresIn: MAGIC_LINK_TTL_SECONDS,
        sendMagicLink: async ({ email, url }) => {
          try {
            await mailer.send(magicLinkMessage({ to: email, url: signInLinkUrl(url) }));
          } catch (error) {
            throw magicLinkSendError(error);
          }
        },
      }),
    ],
    user: {
      additionalFields: {
        // None until the sign-in gives one (hooks.ts).
        role: { type: "string", required: false, input: false },
        // No default here: the database has one.
        extraRoles: { type: "string[]", required: false, input: false },
        githubLogin: { type: "string", required: false, input: true },
        status: { type: "string", required: false, input: false, defaultValue: "ACTIVE" },
      },
      validateUserInfo: (data) => validateUserInfoHook(deps, data),
    },
    account: {
      accountLinking: {
        // Linking needs a verified local email (the default) and a verified GitHub
        // email (checked by Better Auth). Refused users are rejected by validateUserInfo.
        enabled: true,
        updateUserInfoOnLink: true,
      },
    },
    // Names change only through PUT /api/me/profile, which checks them.
    disabledPaths: ["/update-user"],
    databaseHooks: {
      user: {
        create: {
          // A sign-in link can be asked for with a name in it, by anyone and for any address. So only GitHub's counts.
          before: async (user, ctx) => ({ data: { ...user, name: isOAuthCallback(ctx) ? nameFromGitHub(user.name) : "" } }),
        },
        update: {
          before: async (data, ctx) => {
            if (data.githubLogin !== undefined && !isOAuthCallback(ctx)) {
              throw new APIError("FORBIDDEN", {
                code: "github_login_read_only",
                message: "The GitHub login is set by GitHub sign-in and cannot be changed here.",
              });
            }
            // Linking GitHub to an account brings GitHub's name along. A blank one doesn't replace theirs.
            // It has to be undefined: Better Auth lays this over what it had, so a name left out would come back.
            if (data.name === undefined) return undefined;
            return { data: { ...data, name: nameFromGitHub(data.name) || undefined } };
          },
          // A profile editor left open now holds an old name, so its save has to be refused as out of date.
          after: async (user, ctx) => {
            if (isOAuthCallback(ctx)) await db.profile.updateMany({ where: { userId: user.id }, data: { updatedAt: now() } });
          },
        },
      },
      session: {
        create: {
          before: async (session, ctx) => {
            const method = methodFromEndpoint(ctx);
            if (!method) {
              throw new APIError("FORBIDDEN", {
                code: "sign_in_method_not_allowed",
                message: "Sessions can only be created by an approved sign-in method.",
              });
            }
            const refusal = await screenSessionCreate(deps, { userId: session.userId, method, invitationId: pressedInvitationId(ctx) });
            if (refusal) {
              throw new APIError("FORBIDDEN", { code: refusal.code, message: refusal.message });
            }
            // After an email link comes a code from their app (authenticator.ts), and there's a short time for it.
            if (method === "github") return { data: { ...session, needsCode: false } };
            return { data: { ...session, needsCode: true, expiresAt: new Date(now().getTime() + CODE_MINUTES * 60_000) } };
          },
          after: async (session, ctx) => {
            const method = methodFromEndpoint(ctx);
            if (!method) return;
            const refusal = await applySignInGrant(deps, { userId: session.userId, method, sessionId: session.id, invitationId: pressedInvitationId(ctx) });
            if (refusal) {
              // The provisional session must not survive a refused grant. The callback turns the error into a redirect.
              await deps.db.session.deleteMany({ where: { id: session.id } });
              throw new APIError("FORBIDDEN", { code: refusal.code, message: refusal.message });
            }
            // With an email link they're signed in once the code is right, so it's counted there.
            if (method !== "github") return;
            const signedIn = await deps.db.user.findUnique({ where: { id: session.userId }, select: { role: true } });
            if (signedIn?.role) {
              await recordEventSafely(deps.db, "core.user.signed_in", {
                actorId: session.userId,
                subjectId: session.userId,
                properties: { method: "github", role: signedIn.role },
              });
            }
          },
        },
        update: {
          // Each visit moves a session's end date. Not for an account without a
          // role, or one that waits for a code: a session it still has ends on the date it already had. And never past a month after signing in.
          before: async (data, ctx) => {
            const current = ctx?.context.session;
            const role: unknown = current?.user.role;
            if (!current || !data.expiresAt) return undefined;
            if (typeof role !== "string" || !isRole(role) || isWaiting(current)) return { data: { ...data, expiresAt: current.session.expiresAt } };
            const last = lastEnd(new Date(current.session.createdAt));
            return new Date(data.expiresAt) > last ? { data: { ...data, expiresAt: last } } : undefined;
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/magic-link") {
          const body = ctx.body as { email?: unknown } | undefined;
          if (typeof body?.email !== "string") return;
          // Cloudflare sets this header and clients cannot forge it at the edge.
          const cfIp = ctx.request?.headers.get("cf-connecting-ip")?.trim();
          const clientIp = cfIp ? cfIp : null;
          const refusal = await screenMagicLinkRequest(deps, rateStore, { email: body.email, clientIp });
          // The same answer as for someone who is invited, so nobody can use this to find out who is.
          // No link is made and no email goes out.
          if (refusal?.code === "sign_in_not_invited") return ctx.json({ status: true });
          if (refusal) {
            throw new APIError(refusal.status, { code: refusal.code, message: refusal.message });
          }
          return;
        }

        if (ctx.path === "/magic-link/verify") {
          // Refuse before the token is consumed. A redirect carries the reason to the sign-in page.
          const token = (ctx.query as { token?: unknown } | undefined)?.token;
          if (typeof token !== "string") return;
          const email = await readVerificationEmail(ctx.context.internalAdapter, token);
          if (!email) return;
          const refusal = await screenMagicLinkEmail(deps, email, invitationIdFromToken(token), true);
          if (refusal) {
            // Only a same-origin path is honoured. An external errorCallbackURL falls back to /sign-in.
            const query = ctx.query as { errorCallbackURL?: unknown } | undefined;
            const target = new URL(safeNextPath(query?.errorCallbackURL, "/sign-in"), ctx.context.baseURL);
            target.searchParams.set("error", refusal.code);
            throw ctx.redirect(target.toString());
          }
          return;
        }

        // The app's own pages ask loadSession(). These paths don't go through it.
        if (OPEN_WHEN_SUSPENDED.has(ctx.path)) return;
        const session = await getSessionFromCtx(ctx);
        if (isSuspended(session)) throw new APIError("FORBIDDEN", { code: "account_suspended", message: REFUSAL_MESSAGES.account_suspended });
        if (isWaiting(session)) throw new APIError("FORBIDDEN", { code: "code_needed", message: "Type the code from your authenticator app first." });
      }),
      // Suspended is the same as signed out, for whoever asks who is signed in. So is waiting for a code.
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/get-session" && (isSuspended(ctx.context.returned) || isWaiting(ctx.context.returned))) return ctx.json(null);
      }),
    },
    rateLimit: { enabled: false },
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;
