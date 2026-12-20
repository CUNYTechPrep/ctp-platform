// Server-side session helpers for server components, route handlers and server
// actions. getSession() is memoised per request with React cache(), so the
// layout and the page share one lookup and one database client.
//
// Defence in depth: proxy.ts redirects requests without a session cookie, and
// these helpers check the session and the role in the page itself.

import { cache } from "react";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";

import { isRole, type Role } from "@/lib/roles";
import { safeNextPath } from "@/lib/auth/redirect";
import { withAuth } from "@/lib/auth/runtime";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: Role;
  githubLogin: string | null;
};

export type CurrentSession = { id: string; user: SessionUser };

const SESSION_COOKIES = ["better-auth.session_token", "__Secure-better-auth.session_token"];

function hasSessionCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(";").some((part) => SESSION_COOKIES.includes(part.split("=")[0]?.trim() ?? ""));
}

/** Path to the sign-in page that returns to `next` afterwards (same-origin only). */
export function signInHref(next: string): string {
  return `/sign-in?next=${encodeURIComponent(safeNextPath(next))}`;
}

// TODO(auth): getSession() is called without returnHeaders, so a renewed session
// cookie is never set and users are signed out at the original cookie expiry.
// Server components cannot set cookies. Fix by refreshing in a route handler or
// the proxy, which can forward set-cookie.

/** The signed-in user, or null. Suspended users and unknown roles are treated as signed out. */
export const getSession = cache(async (): Promise<CurrentSession | null> => {
  const requestHeaders = await headers();
  if (!hasSessionCookie(requestHeaders.get("cookie"))) return null;

  return withAuth(async (auth) => {
    const result = await auth.api.getSession({ headers: requestHeaders });
    if (!result) return null;
    const user = result.user as typeof result.user & { role?: unknown; githubLogin?: unknown; status?: unknown };
    if (user.status !== "ACTIVE" || typeof user.role !== "string" || !isRole(user.role)) return null;
    return {
      id: result.session.id,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image ?? null,
        role: user.role,
        githubLogin: typeof user.githubLogin === "string" ? user.githubLogin : null,
      },
    };
  });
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
  if (!roles.includes(session.user.role)) forbidden();
  return session;
}

/** Requires a session whose role may see platform-only pages (not GUEST). */
export async function requirePlatformUser(next: string): Promise<CurrentSession> {
  const session = await requireUser(next);
  if (session.user.role === "GUEST") forbidden();
  return session;
}
