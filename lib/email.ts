// Mailer interface for magic-link email. Production sends through the Resend
// HTTP API. Local development logs the message and keeps the last message per
// address in an outbox, which the dev-only route /api/dev/outbox reads.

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
    "The link works once and expires in 15 minutes.",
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
    '<p style="font-size:13px;color:#4a5160">The link works once and expires in 15 minutes. If you did not ask for it, you can ignore this email.</p>',
    "</body></html>",
  ].join("");
  return { to: input.to, subject, text, html };
}

/** Resend HTTP API. Errors name the HTTP status only, never the response body or key. */
export function createResendMailer(options: { apiKey: string; from: string; fetchImpl?: typeof fetch }): Mailer {
  const fetchImpl = options.fetchImpl ?? fetch;
  return {
    async send(message) {
      const response = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: options.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
      });
      if (!response.ok) {
        throw new Error(`Resend request failed with HTTP ${response.status}`);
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

/** Mailer that refuses to send. Used when no sender is configured, so sign-in fails closed. */
export function createUnconfiguredMailer(): Mailer {
  return {
    async send() {
      throw new Error("Email is not configured. Set RESEND_API_KEY and EMAIL_FROM, or DEV_OUTBOX=1 for local development.");
    },
  };
}
