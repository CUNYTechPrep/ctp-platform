// Reads the email behind a magic-link token without consuming it, and makes a
// token for an email that has already been checked. The plugin stores the token under the identifier "magic-link:<token>" (storeToken is
// "plain" in our config) with a JSON value that includes the email.

import { randomBytes } from "node:crypto";

import { AFTER_SIGN_IN, codeHref } from "./redirect";
import type { Db } from "./store";

export type VerificationReader = {
  findVerificationValue(identifier: string): Promise<{ value: string } | null>;
};

export async function readVerificationEmail(reader: VerificationReader, token: string): Promise<string | null> {
  const row = await reader.findVerificationValue(`magic-link:${token}`);
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.value) as { type?: unknown; email?: unknown };
    return parsed.type === "magic-link" && typeof parsed.email === "string" ? parsed.email : null;
  } catch {
    return null;
  }
}

/** Whether a link can still sign someone in. Reading it uses nothing up. */
export async function linkStillWorks(db: Pick<Db, "verification">, token: string, now = new Date()): Promise<boolean> {
  const row = await db.verification.findFirst({ where: { identifier: `magic-link:${token}` }, orderBy: { createdAt: "desc" }, select: { expiresAt: true } });
  return row !== null && row.expiresAt > now;
}

export type VerificationWriter = {
  createVerificationValue(data: { identifier: string; value: string; expiresAt: Date }): Promise<unknown>;
};

const PRESSED_LINK_SECONDS = 60;

/**
 * The invitation a token was made for (createSignInPath), or null for a link that
 * was asked for on the sign-in page. Only for a token that has been found in the
 * database: that proves we made all of it, the id included.
 */
export function invitationIdFromToken(token: unknown): string | null {
  if (typeof token !== "string") return null;
  const split = token.indexOf("-"); // The plugin's own tokens are only letters.
  return split < 0 ? null : token.slice(split + 1) || null;
}

/**
 * The path that signs this email in, for a browser that is sent there right
 * away. The invitation must be proven already (lib/invitations/link.ts). The sign-in
 * policy still runs when the path is opened, as it does for an emailed link. The
 * token names the invitation, so the sign-in uses that one or none.
 */
export async function createSignInPath(writer: VerificationWriter, invitation: { id: string; email: string }, now: Date): Promise<string> {
  const token = `${randomBytes(32).toString("hex")}-${invitation.id}`;
  await writer.createVerificationValue({
    identifier: `magic-link:${token}`,
    value: JSON.stringify({ type: "magic-link", email: invitation.email }),
    expiresAt: new Date(now.getTime() + PRESSED_LINK_SECONDS * 1000),
  });
  const query = new URLSearchParams({ token, callbackURL: codeHref(AFTER_SIGN_IN), errorCallbackURL: "/sign-in" });
  return `/api/auth/magic-link/verify?${query.toString()}`;
}
