// Server-side session helpers for server components, route handlers and server
// actions. getSession() is memoised per request with React cache(), so the
// layout and the page share one lookup and one database client.
//
// Defence in depth: proxy.ts redirects requests without a session cookie, and
// these helpers check the session and the role in the page itself.

import { createHmac, timingSafeEqual } from "node:crypto";

import { cache } from "react";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";

import { can, isOnStaff, STAFF_ACCESS, storedAccess, type Permission, type StaffRole } from "@/lib/permissions";
import { isRole, rolesOf, type Role } from "@/lib/roles";
import { isHiddenByDrop } from "@/lib/cohorts/dropped";
import { needsAppFirst, type Waiting } from "@/lib/auth/authenticator";
import { methodsFor } from "@/lib/auth/policy";
import { codeHref, signInHref } from "@/lib/auth/redirect";
import { withAuth } from "@/lib/auth/runtime";
import type { AuthInstance } from "@/lib/auth/create-auth";
import { canRenew } from "@/lib/auth/session-length";
import type { Db } from "@/lib/auth/store";
import { ensureProfile, type ProfileRow } from "@/lib/profiles/service";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  /** Every role they have, the main one first. A page or route opens when any of them allows it. */
  roles: Role[];
  /** What they may do as staff. Empty for everyone else. */
  staffRoles: StaffRole[];
  extraPermissions: Permission[];
  /** Someone on staff who owns a model backend, so they can open the page about it. */
  ownsBackend: boolean;
  githubLogin: string | null;
  /** They were dropped, and no other role counts now (lib/cohorts/dropped.ts). They see nothing that's shared with members. */
  dropped: boolean;
};

export type CurrentSession = { id: string; user: SessionUser; profile: ProfileRow; /** Their session can end later now. The layout asks for that (components/ctp/keep-signed-in.tsx). Null when its end is fixed. */ renews: boolean | null };

const SESSION_COOKIES = ["better-auth.session_token", "__Secure-better-auth.session_token"];

function hasSessionCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(";").some((part) => SESSION_COOKIES.includes(part.split("=")[0]?.trim() ?? ""));
}

/**
 * The session for these request headers, or null. Suspended users, accounts
 * without a role, and whoever still has to type a code after an email link are treated as signed out. The user's profile is created here if it is
 * missing (see ensureProfile), so every signed-in request has one.
 */
export async function loadSession(auth: AuthInstance, db: Db, requestHeaders: Headers): Promise<CurrentSession | null> {
  if (!hasSessionCookie(requestHeaders.get("cookie"))) return null;
  // A page can't set a cookie. So it never moves the end of a session, or the database and the cookie wouldn't agree.
  const result = await auth.api.getSession({ headers: requestHeaders, query: { disableRefresh: true } });
  if (!result) return null;
  const user = result.user as typeof result.user & { role?: unknown; extraRoles?: unknown; githubLogin?: unknown; status?: unknown };
  // Better Auth answers null for this one already (create-auth.ts).
  if (result.session.needsCode !== false) return null;
  if (user.status !== "ACTIVE" || typeof user.role !== "string" || !isRole(user.role)) return null;
  const roles = rolesOf({ role: user.role, extraRoles: Array.isArray(user.extraRoles) ? user.extraRoles.filter((role): role is Role => typeof role === "string" && isRole(role)) : [] });
  const [dropped, [access, owns]] = await Promise.all([roles.includes("FELLOW") && isHiddenByDrop(db, user.id), isOnStaff({ roles }) ? Promise.all([db.staffAccess.findUnique({ where: { userId: user.id }, ...STAFF_ACCESS }), db.backendOwner.count({ where: { userId: user.id, kind: "STAFF" } })]) : ([null, 0] as const)]);
  const sessionUser: SessionUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    roles,
    // Better Auth doesn't know about it, so no answer of its own has it.
    ...storedAccess(access),
    ownsBackend: owns > 0,
    githubLogin: typeof user.githubLogin === "string" ? user.githubLogin : null,
    dropped,
  };
  const profile = await ensureProfile(db, sessionUser);
  return { id: result.session.id, user: sessionUser, profile, renews: auth.options.session.disableSessionRefresh ? null : canRenew(result.session) };
}

/** The token in the session cookie, when we signed it. */
function tokenFrom(cookieHeader: string | null, secret: string): string | null {
  for (const part of cookieHeader?.split(";") ?? []) {
    const [name = "", ...rest] = part.trim().split("=");
    if (!SESSION_COOKIES.includes(name)) continue;
    let value: string;
    try {
      value = decodeURIComponent(rest.join("="));
    } catch {
      continue;
    }
    const split = value.lastIndexOf(".");
    if (split < 1) continue;
    const token = value.slice(0, split);
    const [given, ours] = [Buffer.from(value.slice(split + 1), "base64"), createHmac("sha256", secret).update(token).digest()];
    if (given.length === ours.length && timingSafeEqual(given, ours)) return token;
  }
  return null;
}

/** Who used an email link and still has to type a code. For the page and the route that take the code, and nothing else. */
export async function loadWaiting(db: Db, secret: string, requestHeaders: Headers, now = new Date()): Promise<Waiting | null> {
  const token = tokenFrom(requestHeaders.get("cookie"), secret);
  if (!token) return null;
  const session = await db.session.findUnique({ where: { token }, select: { id: true, needsCode: true, expiresAt: true, user: { select: { id: true, email: true, status: true, role: true, extraRoles: true } } } });
  if (!session?.needsCode || session.expiresAt <= now || session.user.status !== "ACTIVE") return null;
  if (!session.user.role) return null;
  const roles = rolesOf({ role: session.user.role, extraRoles: session.user.extraRoles });
  if (!methodsFor(roles).includes("magic-link") || (await needsAppFirst(db, session.user.id, roles))) return null;
  return { sessionId: session.id, userId: session.user.id, email: session.user.email, endsAt: session.expiresAt };
}

/**
 * Whether these headers have a sign-in of ours that is over, so the page can say why it's gone. Only someone with a cookie that we signed
 * gets a yes, and never for one that's still open or waiting. The row may be gone already: Better Auth deletes one that ended.
 */
export async function signInEnded(db: Db, secret: string, requestHeaders: Headers, now = new Date()): Promise<boolean> {
  const token = tokenFrom(requestHeaders.get("cookie"), secret);
  if (!token) return false;
  const session = await db.session.findUnique({ where: { token }, select: { expiresAt: true } });
  return session === null || session.expiresAt <= now;
}

/** For the sign-in pages: goes on to the page that takes the code, for someone who still has to type one. */
export async function goOnToCode(next: string): Promise<void> {
  const requestHeaders = await headers();
  if (!hasSessionCookie(requestHeaders.get("cookie"))) return;
  if (await withAuth((_auth, db, { config }) => loadWaiting(db, config.secret, requestHeaders))) redirect(codeHref(next));
}

/** The signed-in user, or null. Memoised per request with cache(). */
export const getSession = cache(async (): Promise<CurrentSession | null> => {
  const requestHeaders = await headers();
  if (!hasSessionCookie(requestHeaders.get("cookie"))) return null;
  return withAuth((auth, db) => loadSession(auth, db, requestHeaders));
});

/** Requires a session. Redirects to sign-in (returning to `next`) when there is none. */
export async function requireUser(next: string): Promise<CurrentSession> {
  const session = await getSession();
  if (!session) redirect(signInHref(next));
  return session;
}

/** Requires a session with one of the roles. Redirects when signed out; shows 403 for the wrong role. */
export async function requireRole(next: string, ...roles: Role[]): Promise<CurrentSession> {
  const session = await requireUser(next);
  if (!session.user.roles.some((role) => roles.includes(role))) forbidden();
  return session;
}

/** Requires a session of someone who may do this. Redirects when signed out; shows 403 to everyone else. */
export async function requirePermission(next: string, permission: Permission | readonly Permission[]): Promise<CurrentSession> {
  const session = await requireUser(next);
  if (![permission].flat().some((each) => can(session.user, each))) forbidden();
  return session;
}

/**
 * For pages that query the database and need the viewer: one database client
 * for the call, the viewer (or null) and the client passed to fn.
 */
export async function withViewer<T>(fn: (viewer: CurrentSession | null, db: Db) => Promise<T>): Promise<T> {
  const requestHeaders = await headers();
  return withAuth((auth, db) => loadSession(auth, db, requestHeaders).then((session) => fn(session, db)));
}

/** The viewer as canViewProfile() takes it. */
export function viewerOf(session: CurrentSession | null) {
  return session ? { userId: session.user.id, roles: session.user.roles, dropped: session.user.dropped } : null;
}
