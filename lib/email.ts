// Mailer interface for magic-link email. Production sends through Cloudflare
// Email Service with the Worker's `EMAIL` send_email binding (docs/auth.md).
// Local development logs the message and keeps the last message per address in
// an outbox, which the dev-only route /api/dev/outbox reads.

import type { KeyValueStore } from "./auth/rate-limit";

export type MailMessage = { to: string; subject: string; text: string; html: string };

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

export type OutboxEntry = MailMessage & { sentAt: string };

const OUTBOX_TTL_SECONDS = 60 * 60;

export function outboxKey(email: string): string {
  return `outbox:${email.trim().toLowerCase()}`;
}

export async function readOutbox(store: KeyValueStore, email: string): Promise<OutboxEntry | null> {
  const raw = await store.get(outboxKey(email));
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as OutboxEntry;
  } catch {
    return null;
  }
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** The sign-in email. Plain text first; the HTML version carries the same link. */
export function magicLinkMessage(input: { to: string; url: string }): MailMessage {
  const subject = "Your CTP sign-in link";
  const text = [
    "Sign in to the CUNY Tech Prep Spring Platform.",
    "",
    input.url,
    "",
    "Open the link, then press Sign in. It works once and expires in 15 minutes.",
    "If you did not ask for it, you can ignore this email.",
    "",
    "CUNY Tech Prep",
  ].join("\n");
  const html = [
    "<!doctype html>",
    '<html lang="en"><body style="font-family:Arial,Helvetica,sans-serif;color:#1b1f2a;line-height:1.5">',
    '<p style="font-weight:bold;color:#1d3f8a">CUNY Tech Prep</p>',
    "<p>Sign in to the CUNY Tech Prep Spring Platform.</p>",
    `<p><a href="${escapeHtml(input.url)}" style="display:inline-block;padding:10px 16px;background:#1d3f8a;color:#ffffff;text-decoration:none;border-radius:6px">Sign in</a></p>`,
    `<p style="font-size:13px;color:#4a5160">If the button does not work, open this link: <a href="${escapeHtml(input.url)}">${escapeHtml(input.url)}</a></p>`,
    '<p style="font-size:13px;color:#4a5160">Press Sign in on the page that opens. The link works once and expires in 15 minutes. If you did not ask for it, you can ignore this email.</p>',
    "</body></html>",
  ].join("");
  return { to: input.to, subject, text, html };
}

/** A sender: a bare address, or a display name with an address. */
export type MailFrom = string | { email: string; name: string };

const ADDRESS = /^[^\s@<>"(),;:]+@[^\s@<>"(),;:]+\.[^\s@<>"(),;:]+$/;
const NAMED_ADDRESS = /^(.+?)\s*<([^<>]+)>$/;

/**
 * Parses EMAIL_FROM. Accepts `no-reply@example.org` or
 * `CUNY Tech Prep <no-reply@example.org>`. Returns null when the value is not
 * one of those shapes, so the caller can name the variable in its error.
 */
export function parseSender(value: string): MailFrom | null {
  const trimmed = value.trim();
  if (ADDRESS.test(trimmed)) return trimmed;
  const match = NAMED_ADDRESS.exec(trimmed);
  if (!match) return null;
  const name = (match[1] ?? "").trim().replace(/^"(.*)"$/, "$1").trim();
  const email = (match[2] ?? "").trim();
  if (!name || !ADDRESS.test(email)) return null;
  return { email, name };
}

/** The part of Cloudflare's `SendEmail` binding this module uses. */
export type EmailBinding = {
  send(message: { to: string; from: MailFrom; subject: string; text: string; html: string }): Promise<{ messageId: string }>;
};

/** True when value looks like a send_email binding (an object with a send method). */
export function isEmailBinding(value: unknown): value is EmailBinding {
  return typeof value === "object" && value !== null && typeof (value as { send?: unknown }).send === "function";
}

/**
 * Why a send failed, in terms the sign-in page can act on:
 * - daily_limit: the account's daily sending quota is used up. Retrying soon will not help.
 * - busy: a short-term rate or burst limit. Retrying in a minute may work.
 * - undeliverable: the recipient address is suppressed or rejected the message.
 * - not_configured: the sender, domain, plan or account needs attention in Cloudflare.
 * - unavailable: a temporary service problem.
 * - failed: anything else.
 */
export type MailFailure = "daily_limit" | "busy" | "undeliverable" | "not_configured" | "unavailable" | "failed";

/** A failed send. The message names the failure and the provider's code only, never the address or the email body. */
export class MailerError extends Error {
  readonly failure: MailFailure;
  readonly code: string | null;

  constructor(failure: MailFailure, code: string | null, detail?: string) {
    super(detail ?? `Email send failed (${code ?? failure})`);
    this.name = "MailerError";
    this.failure = failure;
    this.code = code;
  }
}

// Error codes from https://developers.cloudflare.com/email-service/api/send-emails/workers-api/
const FAILURE_BY_CODE: Record<string, MailFailure> = {
  E_DAILY_LIMIT_EXCEEDED: "daily_limit",
  E_RATE_LIMIT_EXCEEDED: "busy",
  E_RECIPIENT_SUPPRESSED: "undeliverable",
  E_DELIVERY_FAILED: "undeliverable",
  E_SENDER_NOT_VERIFIED: "not_configured",
  E_SENDER_DOMAIN_NOT_AVAILABLE: "not_configured",
  E_SENDER_DOMAIN_NOT_CONFIGURED: "not_configured",
  E_RECIPIENT_NOT_ALLOWED: "not_configured",
  E_RECIPIENT_PLAN_RESTRICTED: "not_configured",
  E_ACCOUNT_SUSPENDED: "not_configured",
  E_EMAIL_SENDING_NOT_READY: "unavailable",
  E_INTERNAL_SERVER_ERROR: "unavailable",
};

const CODE_SHAPE = /^E_[A-Z_]+$/;

/** Maps an error thrown by the binding to a MailerError. Unknown codes become "failed". */
export function cloudflareMailerError(error: unknown): MailerError {
  const raw = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
  // Only a code of the documented shape is kept, so nothing else from the error reaches logs.
  const code = typeof raw === "string" && CODE_SHAPE.test(raw) ? raw : null;
  const failure = (code !== null && Object.hasOwn(FAILURE_BY_CODE, code) ? FAILURE_BY_CODE[code] : undefined) ?? "failed";
  return new MailerError(failure, code);
}

/** Cloudflare Email Service through the Worker's send_email binding. */
export function createCloudflareMailer(options: { binding: EmailBinding; from: MailFrom }): Mailer {
  return {
    async send(message) {
      try {
        await options.binding.send({
          to: message.to,
          from: options.from,
          subject: message.subject,
          text: message.text,
          html: message.html,
        });
      } catch (error) {
        throw cloudflareMailerError(error);
      }
    },
  };
}

/**
 * Development mailer. Logs the message (including the sign-in link) and, when a
 * store is given, keeps the last message per address for /api/dev/outbox.
 * Only selected when DEV_OUTBOX=1.
 */
export function createDevMailer(options: { store: KeyValueStore | null; log?: (line: string) => void; now?: () => Date }): Mailer {
  const log = options.log ?? ((line: string) => console.log(line));
  const now = options.now ?? (() => new Date());
  return {
    async send(message) {
      log(`[dev-mail] to=${message.to} subject=${JSON.stringify(message.subject)}\n${message.text}`);
      if (options.store) {
        const entry: OutboxEntry = { ...message, sentAt: now().toISOString() };
        await options.store.put(outboxKey(message.to), JSON.stringify(entry), OUTBOX_TTL_SECONDS);
      }
    },
  };
}

export const UNCONFIGURED_MESSAGE =
  "Email is not configured. Set EMAIL_FROM and bind EMAIL (send_email) for Cloudflare Email Service, or DEV_OUTBOX=1 for local development.";

/** Mailer that refuses to send. Used when no sender is configured, so sign-in fails closed. */
export function createUnconfiguredMailer(): Mailer {
  return {
    async send() {
      throw new MailerError("not_configured", null, UNCONFIGURED_MESSAGE);
    },
  };
}
