// Coarse sign-in check before a protected page renders: a request without a
// session cookie is sent to /sign-in with ?next= set. This does not check the
// session in the database. Pages check it again with lib/auth/session.ts
// (requireUser / requireRole), so this is the first of two layers.

import { NextResponse, type NextRequest } from "next/server";

import { safeNextPath } from "./lib/auth/redirect";

const SESSION_COOKIES = ["better-auth.session_token", "__Secure-better-auth.session_token"];

export function proxy(request: NextRequest) {
  const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
  if (hasSession) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  const target = new URL("/sign-in", request.url);
  target.searchParams.set("next", safeNextPath(`${pathname}${search}`, "/"));
  return NextResponse.redirect(target);
}

export const config = {
  matcher: ["/me/:path*", "/admin/:path*", "/directory/:path*", "/docs/:path*", "/dev-help/:path*"],
};
