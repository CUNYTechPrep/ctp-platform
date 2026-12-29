// Mailer interface for sign-in and invitation email. Production sends through Cloudflare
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

/** An email around one link. Plain text first; the HTML version carries the same link and words. */
function linkMessage(input: { to: string; subject: string; lead: string[]; button: string; url: string; notes: string[] }, /** What's between the lines of `lead` in the text version. */ between = "\n"): MailMessage {
  const { to, subject, lead, button, url, notes } = input;
  const text = [lead.join(between), "", url, "", ...notes, "", "CUNY Tech Prep"].join("\n");
  const href = escapeHtml(url);
  const html = [
    "<!doctype html>",
    '<html lang="en"><body style="font-family:Arial,Helvetica,sans-serif;color:#111418;line-height:1.5">',
    '<p style="font-weight:bold;color:#1f5fd1">CUNY Tech Prep</p>',
    ...lead.map((line) => `<p>${escapeHtml(line)}</p>`),
    `<p><a href="${href}" style="display:inline-block;padding:10px 16px;background:#1f5fd1;color:#ffffff;text-decoration:none;border-radius:9999px">${escapeHtml(button)}</a></p>`,
    `<p style="font-size:13px;color:#545b66">If the button does not work, open this link: <a href="${href}">${href}</a></p>`,
    `<p style="font-size:13px;color:#545b66">${notes.map(escapeHtml).join(" ")}</p>`,
    "</body></html>",
  ].join("");
  return { to, subject, text, html };
}

/** The sign-in email. */
export function magicLinkMessage(input: { to: string; url: string }): MailMessage {
  return linkMessage({
    ...input,
    subject: "Your CTP sign-in link",
    lead: ["Sign in to the CUNY Tech Prep Engineering Platform."],
    button: "Sign in",
    notes: ["Open the link, then press Continue. It works once and expires in 15 minutes.", "If you did not ask for it, you can ignore this email."],
  });
}

/** An email from a feature to one person, with or without a link (lib/email/person.ts). An empty line in the text starts a new paragraph. */
export function personMessage(input: { to: string; subject: string; text: string; url: string | null }): MailMessage {
  const { to, subject, url } = input;
  const paragraphs = input.text.split(/\n\s*\n/).map((each) => each.trim());
  const why = "You got this email because you have an account on the CUNY Tech Prep platform.";
  if (url) return linkMessage({ to, subject, lead: paragraphs, button: "Open it on the platform", url, notes: [why] }, "\n\n");
  const html = [
    "<!doctype html>",
    '<html lang="en"><body style="font-family:Arial,Helvetica,sans-serif;color:#111418;line-height:1.5">',
    '<p style="font-weight:bold;color:#1f5fd1">CUNY Tech Prep</p>',
    ...paragraphs.map((each) => `<p>${escapeHtml(each)}</p>`),
    `<p style="font-size:13px;color:#545b66">${why}</p>`,
    "</body></html>",
  ].join("");
  return { to, subject, text: [paragraphs.join("\n\n"), "", why, "", "CUNY Tech Prep"].join("\n"), html };
}

const endDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "America/New_York" });

export type InvitationMail = {
  to: string;
  /** The role's label, for example "Mentor". */
  role: string;
  expiresAt: Date;
  signInUrl: string;
  /** The person's own link, for a role that may sign in by email. Null for a role that uses GitHub. */
  link: string | null;
  githubLogin: string | null;
};

/** The invitation email that staff choose to send. */
export function invitationMessage(input: InvitationMail): MailMessage {
  const { to, role, link, signInUrl, githubLogin } = input;
  const ends = endDate.format(input.expiresAt);
  const lead = ["You're invited to the CUNY Tech Prep Engineering Platform.", `Your role: ${role}.`];
  const subject = "Your invitation to the CUNY Tech Prep platform";
  if (link) {
    return linkMessage({
      to,
      subject,
      lead: [...lead, "You need your phone and about 5 minutes. You connect an authenticator app, a free app that shows a code."],
      button: "Sign in",
      url: link,
      notes: [
        `The link signs you in as ${to}, so please don't forward it.`,
        `It works once, until ${ends}. If you stop halfway, ask for a new link on the sign-in page.`,
        "If it ends before you use it, ask CTP staff for a new invitation.",
        `Once you have signed in, you can get a new link any time at ${signInUrl}`,
      ],
    });
  }
  const account = githubLogin ? `Use your GitHub account @${githubLogin}.` : `Use the GitHub account that has ${to} as a verified email.`;
  return linkMessage({
    to,
    subject,
    lead: [...lead, "You sign in with GitHub."],
    button: "Go to sign-in",
    url: signInUrl,
    notes: [account, `The invitation ends on ${ends}.`],
  });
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
