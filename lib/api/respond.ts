// Shared helpers for route handlers: JSON responses, the same-origin check for
// state-changing requests, and reading JSON bodies. Pure where it can be.

import type { ZodError } from "zod";

export type ApiErrorCode = "unauthenticated" | "forbidden" | "bad_origin" | "bad_request" | "validation" | "not_found" | "conflict" | "too_large" | "unsupported_type" | "unavailable";

const NO_STORE = { "Cache-Control": "private, no-store" };

export function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

export function errorResponse(
  status: number,
  code: ApiErrorCode,
  message: string,
  fieldErrors?: Record<string, string>,
): Response {
  return jsonResponse({ error: code, message, ...(fieldErrors ? { fieldErrors } : {}) }, status);
}

/** Zod issues as one message per field (the first wins), keyed by the top-level field name. */
export function fieldErrorsFrom(error: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = typeof issue.path[0] === "string" ? issue.path[0] : "form";
    out[field] ??= issue.message;
  }
  return out;
}

/**
 * Same-origin check for state-changing requests. SameSite=Lax already keeps
 * session cookies off cross-site POST, PUT and DELETE; this refuses a request
 * whose Origin header is missing or names another origin.
 */
export function isSameOrigin(requestUrl: string, originHeader: string | null): boolean {
  if (!originHeader) return false;
  try {
    return new URL(originHeader).origin === new URL(requestUrl).origin;
  } catch {
    return false;
  }
}

export function sameOriginOrResponse(request: Request): Response | null {
  return isSameOrigin(request.url, request.headers.get("origin"))
    ? null
    : errorResponse(403, "bad_origin", "This request must come from the platform's own pages.");
}

/** Parsed JSON body, or undefined when the body is missing or not JSON. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
