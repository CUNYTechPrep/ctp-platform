// The one way for a feature to email someone (docs/email.md).
//
//   await emailPerson(db, { userId, subject: "You're in for demo night", text: "See you there on May 15.", path: "/events/demo-night" });
//
// You say who by their id. The address is looked up here and never comes back, not in the answer
// and not in a log. It never throws, so an email that doesn't work never breaks the request.
// Call it after a transaction, never inside one: it has one of its own.
// Sign-in links and invitations don't go through here (lib/auth/create-auth.ts, lib/invitations/send.ts).

import { readAuthConfig } from "../auth/config";
import { mailerFor } from "../auth/create-auth";
import type { KeyValueStore } from "../auth/rate-limit";
import { safeNextPath } from "../auth/redirect";
import { kvFromEnv } from "../auth/runtime";
import type { Db } from "../auth/store";
import { hiddenByDrop } from "../cohorts/dropped";
import { isPractice, keepSent } from "../dev-sent";
import { MailerError, personMessage, type Mailer } from "../email";
import { readRuntimeEnv, stringVar, type RuntimeEnv } from "../env";
import { recordEvent } from "../events/record";
import { logError } from "../observability/log";
import { looksLike } from "../observability/private";

export type PersonEmail = {
  /** The id of who gets it. */
  userId: string;
  /** One line. */
  subject: string;
  /** Plain text. An empty line starts a new paragraph. */
  text: string;
  /** A page of the platform to link to, like /events/demo-night. */
  path?: string;
};

/**
 * Why nothing was sent:
 * - off: email isn't set up here.
 * - nobody: there's no such person, or they left, were dropped or can't sign in now. It doesn't say which.
 * - message: the subject or the text is empty, too long, or has an address, a link or a key in it, or the path isn't a page of ours.
 * - too many: they got as many as they can today, or everyone together did.
 * - email: the email service said no, or something went wrong.
 */
export type EmailResult = { sent: true } | { sent: false; why: "off" | "nobody" | "message" | "too many" | "email" };

export const MOST = { subject: 120, text: 5_000 };
/** In 24 hours. The second is for all features together, so they can't use up what sign-in links need. */
export const A_DAY = { person: 5, everyone: 400 };
const DAY_MS = 24 * 60 * 60 * 1000;
/** Addresses that nobody has. The made-up people on staging have one, and mail to it would only bounce. */
const NOBODYS = /(^|[@.])(example\.(com|net|org)|example|test|invalid|localhost)$/i;

const no = (why: Extract<EmailResult, { sent: false }>["why"]): EmailResult => ({ sent: false, why });
const hasPrivate = (text: string) => text.split(/\s+/).some((word) => ["email", "link", "key"].includes(looksLike(word)));

/** Endings of files, which no website has. Any other word with a dot in it can turn into a link in a mail app. */
const FILES = /^(js|jsx|ts|tsx|mjs|json|html?|css|csv|txt|pdf|png|jpe?g|svg|docx?|xlsx?|pptx?)$/i;
/** An address of a website, also one without https:// in front. When it isn't clear, it's one. */
export function hasWebAddress(text: string): boolean {
  // Letters that only look different, other full stops, and characters that nobody sees.
  const plain = text.normalize("NFKC").replace(/[\u3002\uff0e\uff61\u2024]/g, ".").replace(/\p{Cf}/gu, "");
  if (/www\.|\b(mailto|tel|sms|javascript|data|https?|ftp):\S/i.test(plain) || /\b\d{1,3}(\.\d{1,3}){3}\b/.test(plain)) return true;
  return [...plain.matchAll(/[\p{L}\p{N}_-]\.([\p{L}\p{N}-]*\p{L}[\p{L}\p{N}-]+)(?![\p{L}\p{N}-])(\.?[/:?#]\S)?/gu)].some(([, ending, more]) => more !== undefined || !FILES.test(ending!));
}

/** The subject, the text and the whole address of the page, or null for an email that shouldn't go. */
export function checkedEmail({ subject, text, path }: Omit<PersonEmail, "userId">, origin: string) {
  if (typeof subject !== "string" || typeof text !== "string") return null;
  const [line, body] = [subject.trim(), text.trim()];
  if (!line || line.length > MOST.subject || /\p{Cc}/u.test(line) || !body || body.length > MOST.text) return null;
  if ([line, body].some((each) => hasPrivate(each) || hasWebAddress(each))) return null;
  const page = path === undefined ? null : safeNextPath(path, "");
  if (page === "" || page?.startsWith("/api/")) return null;
  return { subject: line, text: body, url: page === null ? null : new URL(page, origin).href };
}

export async function emailPerson(
  db: Db,
  email: PersonEmail,
  { env: given, store, mailer, now = new Date() }: { env?: RuntimeEnv; store?: KeyValueStore; mailer?: Mailer; now?: Date } = {},
): Promise<EmailResult> {
  try {
    const env = given ?? (await readRuntimeEnv());
    const practice = isPractice(env);
    const origin = stringVar(env, "BETTER_AUTH_URL");
    if (!origin || (!practice && !stringVar(env, "EMAIL_FROM"))) return no("off");
    const checked = checkedEmail(email, origin);
    if (!checked) return no("message");

    const person = await db.user.findFirst({ where: { id: String(email.userId), status: "ACTIVE", role: { not: null }, NOT: hiddenByDrop(now) }, select: { id: true, email: true } });
    if (!person || (!practice && NOBODYS.test(person.email))) return no("nobody");

    const today = { name: "core.email.requested", occurredAt: { gt: new Date(now.getTime() - DAY_MS) } };
    // Counted and written down one at a time, and before it goes out. The sending is after it, so nobody waits for that.
    const fits = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('person-email'))::text`;
      const theirs = await tx.event.count({ where: { ...today, subjectType: "user", subjectId: person.id } });
      const all = await tx.event.count({ where: today });
      if (theirs >= A_DAY.person || all >= A_DAY.everyone) return false;
      await recordEvent(tx, "core.email.requested", { subjectId: person.id, occurredAt: now, properties: {} });
      return true;
    });
    if (!fits) {
      logError("email.person.too_many");
      return no("too many");
    }

    const message = personMessage({ to: person.email, ...checked });
    if (practice) {
      const kept = store ?? kvFromEnv(env);
      if (kept) await keepSent(kept, "email", { to: message.to, subject: message.subject, text: message.text }, now);
      return { sent: true };
    }
    try {
      await (mailer ?? mailerFor(readAuthConfig(env), null)).send(message);
      return { sent: true };
    } catch (error) {
      logError("email.person.not_sent", { failure: error instanceof MailerError ? error.failure : "failed" }, error);
    }
  } catch (error) {
    logError("email.person.no_answer", {}, error);
  }
  return no("email");
}
