// The link in a sign-in email opens a page with a button, and the button signs
// in. Mail systems open links to check them, and Better Auth's own address uses
// up the link the first time that anything opens it.

import { AFTER_SIGN_IN, codeHref, safeNextPath } from "./redirect";

export const SIGN_IN_LINK_PAGE = "/sign-in/confirm";
/** Where the button sends its form. */
export const SIGN_IN_LINK_ACTION = "/api/sign-in-link";

const FIELDS = ["token", "callbackURL", "errorCallbackURL"] as const;
export type SignInLink = Record<(typeof FIELDS)[number], string>;

/** What the link carries. Null when there's no token. Only paths of our own are kept. */
export function readSignInLink(get: (name: string) => unknown): SignInLink | null {
  const token = get("token");
  if (typeof token !== "string" || !/^[\w-]{1,200}$/.test(token)) return null;
  return { token, callbackURL: safeNextPath(get("callbackURL"), AFTER_SIGN_IN), errorCallbackURL: safeNextPath(get("errorCallbackURL"), "/sign-in") };
}

/** The address for the email, from the one that Better Auth made. */
export function signInLinkUrl(verifyUrl: string): string {
  const from = new URL(verifyUrl);
  const to = new URL(SIGN_IN_LINK_PAGE, from.origin);
  for (const name of FIELDS) {
    const value = from.searchParams.get(name);
    if (value !== null) to.searchParams.set(name, value);
  }
  return to.toString();
}

/** The request that Better Auth gets once someone has pressed the button. */
export function verifyRequest(request: Request, link: SignInLink): Request {
  const url = new URL("/api/auth/magic-link/verify", request.url);
  for (const name of FIELDS) url.searchParams.set(name, link[name]);
  // The link alone opens nothing. Next they type a code, and that page goes on to where they were going.
  url.searchParams.set("callbackURL", codeHref(link.callbackURL));
  const headers = new Headers(request.headers);
  for (const name of ["content-type", "content-length"]) headers.delete(name);
  return new Request(url, { headers });
}
