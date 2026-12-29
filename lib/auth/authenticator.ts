// The code that comes after an email link (docs/auth.md). Someone who has an email link has a session that opens
// nothing yet: loadSession() treats it as signed out. The first time, they connect an authenticator app here. After
// that, they type a code from it, or one of their backup codes. Only then does the session open anything.
//
// The secret is encrypted, backup codes are hashed, and neither is ever logged or shown again.

import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, randomInt } from "node:crypto";

import { lockFor, NOT_STAFF_NOW } from "../admin/roles";
import { writeAudit } from "../admin/write-audit";
import { recordEventSafely } from "../events/record";
import { logError } from "../observability/log";
import { canUseBoth } from "./policy";
import type { Role } from "../roles";
import { SESSION_DAYS } from "./session-length";
import type { Db, Tx } from "./store";
import { base32, matchingStep, newSecret, setUpAddress } from "./totp";
import { kindOf, plainCode, SIX_DIGITS } from "./typed-code";

/** How long there is to type a code after the link, for everyone, also while they connect an app. The page says until when. */
export const CODE_MINUTES = 15;
export const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;
export const BACKUP_CODES = 10;
/** Wrong codes in a row before a wait. */
export const TRIES = 5;
const [FIRST_WAIT, LONGEST_WAIT] = [15, 24 * 60];
const ISSUER = "CUNY Tech Prep";
/** Without the letters and digits that look like each other. */
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";

/** Who's waiting to type a code, from loadWaiting() in session.ts. */
export type Waiting = { sessionId: string; userId: string; email: string; /** When the sign-in ends, unless the code was right by then. */ endsAt: Date };

export type CodeStep =
  | { kind: "connect"; /** What the QR code says. */ address: string; /** The same secret, to type. */ key: string; /** An earlier sign-in was shown another secret, so there may be an entry in their app that never gives a right code. */ startedBefore: boolean }
  | { kind: "code"; /** There were too many wrong codes, and none counts yet. */ locked?: string }
  | { /** The sign-in is over: it was ended meanwhile, or their account isn't open anymore. */ kind: "ended" };

export type CodeResult = { ok: true; /** Only right after connecting, and never again. */ backupCodes?: string[]; /** How many are left, after one was used. */ left?: number } | { ok: false; status: 409 | 422 | 429; message: string };

/** Only what kind of code it was, and nothing about how close it came. */
const WRONG = {
  app: "That code isn't right. Wait for the next one in your app, then type it. Still wrong? Set the time on your phone to automatic.",
  backup: "That backup code isn't right, or it was used before. Check each letter and digit, or type another one.",
};
const AGAIN = "This page is out of date. Reload it, then scan the new QR code.";
const waitWords = (until: Date, now: Date, endsAt: Date) => {
  const minutes = Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 60_000));
  const time = minutes < 60 ? `${minutes} ${minutes === 1 ? "minute" : "minutes"}` : `${Math.ceil(minutes / 60)} ${minutes <= 60 ? "hour" : "hours"}`;
  // The wait mostly outlasts the sign-in, and then only a new link helps.
  return `Too many wrong codes. Wait ${time}, then ${until < endsAt ? "reload this page and try again" : "ask for a new sign-in link"}. Lost your phone or your app? Ask CTP staff to reset it.`;
};

const keyFor = (secret: string, use: string) => Buffer.from(hkdfSync("sha256", secret, "", `ctp authenticator ${use}`, 32));

/** Bound to the person, so a row that's copied to someone else can't be read. */
export function seal(bytes: Uint8Array, userId: string, authSecret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(authSecret, "secret"), iv).setAAD(Buffer.from(userId));
  const sealed = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64");
}

export function unseal(stored: string, userId: string, authSecret: string): Uint8Array {
  const bytes = Buffer.from(stored, "base64");
  const decipher = createDecipheriv("aes-256-gcm", keyFor(authSecret, "secret"), bytes.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(userId));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
}

const hashOf = (code: string, userId: string, authSecret: string) => createHmac("sha256", keyFor(authSecret, "backup")).update(`${userId}:${plainCode(code)}`).digest("base64url");
const newBackupCode = () => {
  const letters = Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  return `${letters.slice(0, 5)}-${letters.slice(5)}`;
};

/** They have an app that's connected, not only one that was shown. */
export const hasApp = async (db: Pick<Db, "authenticator">, userId: string) => (await db.authenticator.count({ where: { userId, confirmedAt: { not: null } } })) > 0;

/**
 * Whether an email link has to wait: they have signed in with GitHub, and connected no app yet. They do that while they're signed in with
 * GitHub, and never from a link. Someone whose roles only allow links has no other way in, so they connect it after their first one.
 */
export async function needsAppFirst(db: Pick<Db, "authenticator" | "account">, userId: string, roles: readonly Role[]): Promise<boolean> {
  if (!canUseBoth(roles)) return false;
  const [github, app] = await Promise.all([db.account.count({ where: { userId, providerId: "github" } }), hasApp(db, userId)]);
  return github > 0 && !app;
}

/** Everything about one person's app waits for this, and so does removing their account. Always first, so two of these never wait for each other. */
const holdAccount = (tx: Tx, userId: string) => tx.$queryRaw`SELECT 1 AS one FROM users WHERE id = ${userId} FOR NO KEY UPDATE`;

/** The database and the app each have a clock. */
const CLOCKS_DIFFER_MS = 5_000;

/** What they see after the link: the QR code the first time, and otherwise a box for the code. */
export async function codeStep(db: Db, authSecret: string, { sessionId, userId, email, endsAt }: Omit<Waiting, "endsAt"> & Partial<Waiting>, now = new Date()): Promise<CodeStep> {
  const fresh = () => ({ secret: seal(newSecret(), userId, authSecret), shownTo: sessionId });
  const found = await db.$transaction(async (tx) => {
    await holdAccount(tx, userId);
    // After a removal nothing of theirs is made again.
    const session = await tx.session.findFirst({ where: { id: sessionId, userId, user: { status: "ACTIVE" } }, select: { createdAt: true } });
    if (!session) return null;
    await tx.authenticator.createMany({ data: { userId, ...fresh() }, skipDuplicates: true });
    // One that another session was shown and didn't confirm is replaced. So a secret that someone else saw never becomes theirs.
    const replaced = await tx.authenticator.updateMany({ where: { userId, confirmedAt: null, shownTo: { not: sessionId } }, data: fresh() });
    return { session, replaced, row: await tx.authenticator.findUniqueOrThrow({ where: { userId }, select: { secret: true, confirmedAt: true, waitUntil: true, createdAt: true } }) };
  });
  if (!found) return { kind: "ended" };
  const { session, replaced, row } = found;
  if (row.confirmedAt && endsAt && row.waitUntil && row.waitUntil > now) return { kind: "code", locked: waitWords(row.waitUntil, now, endsAt) };
  if (row.confirmedAt) return { kind: "code" };
  // The row stays when its secret is replaced. So after a reload, one that's older than this sign-in still says that there was another.
  const startedBefore = replaced.count > 0 || row.createdAt.getTime() < session.createdAt.getTime() - CLOCKS_DIFFER_MS;
  const secret = unseal(row.secret, userId, authSecret);
  return { kind: "connect", address: setUpAddress(secret, email, ISSUER), key: base32(secret), startedBefore };
}

/** Checks a code and opens the session when it's right. The first right code also connects the app. */
export async function enterCode(db: Db, authSecret: string, waiting: Waiting, code: string, now: Date): Promise<CodeResult> {
  const { sessionId, userId, endsAt } = waiting;
  const kind = kindOf(code);
  // It can't be right, so it's no try. Whoever guesses learns nothing from it.
  if (kind === "short") return { ok: false, status: 422, message: SIX_DIGITS };
  const result = await undoneWhenEnded(db, async (tx): Promise<CodeResult> => {
    // One try after the other, so many at once can't get past the limit or use one code twice.
    await holdAccount(tx, userId);
    const row = await tx.authenticator.findUnique({ where: { userId }, select: { secret: true, confirmedAt: true, shownTo: true, lastStep: true, misses: true, waitUntil: true } });
    if (!row || (!row.confirmedAt && row.shownTo !== sessionId)) return { ok: false, status: 409, message: AGAIN };
    if (row.waitUntil && row.waitUntil > now) return { ok: false, status: 429, message: waitWords(row.waitUntil, now, endsAt) };

    const step = matchingStep(unseal(row.secret, userId, authSecret), plainCode(code), now, row.lastStep);
    if (!row.confirmedAt) {
      // They have no backup codes yet.
      if (step === null) return { ok: false, status: 422, message: kind === "app" ? WRONG.app : SIX_DIGITS };
      const backupCodes = await connect(tx, authSecret, userId, step, now);
      if (!(await open(tx, waiting, now))) throw new Ended();
      return { ok: true, backupCodes };
    }

    const usedBackup = step === null && (await tx.backupCode.updateMany({ where: { userId, hash: hashOf(code, userId, authSecret), usedAt: null }, data: { usedAt: now } })).count === 1;
    if (step === null && !usedBackup) {
      const misses = row.misses + 1;
      // Every five in a row, and twice as long each time, up to a day.
      const waitUntil = misses % TRIES === 0 ? new Date(now.getTime() + Math.min(LONGEST_WAIT, FIRST_WAIT * 2 ** (misses / TRIES - 1)) * 60_000) : null;
      await tx.authenticator.update({ where: { userId }, data: { misses, waitUntil } });
      return waitUntil ? { ok: false, status: 429, message: waitWords(waitUntil, now, endsAt) } : { ok: false, status: 422, message: WRONG[kind] };
    }
    await tx.authenticator.update({ where: { userId }, data: { misses: 0, waitUntil: null, ...(step === null ? {} : { lastStep: step }) } });
    if (!(await open(tx, waiting, now))) throw new Ended();
    return usedBackup ? { ok: true, left: await tx.backupCode.count({ where: { userId, usedAt: null } }) } : { ok: true };
  });
  if (result.ok) await signedIn(db, userId);
  return result;
}

/** Saves that the app is theirs, and makes their backup codes. */
async function connect(tx: Tx, authSecret: string, userId: string, step: number, now: Date): Promise<string[]> {
  const codes = Array.from({ length: BACKUP_CODES }, newBackupCode);
  await tx.authenticator.update({ where: { userId }, data: { confirmedAt: now, lastStep: step } });
  await tx.backupCode.createMany({ data: codes.map((each) => ({ userId, hash: hashOf(each, userId, authSecret) })) });
  await writeAudit(tx, { actorId: userId, action: "user.authenticator_connected", targetType: "user", targetId: userId });
  return codes;
}

/** Connects an app for someone who's signed in with GitHub already. Email links work for them from then on. */
export async function connectApp(db: Db, authSecret: string, { sessionId, userId }: Pick<Waiting, "sessionId" | "userId">, code: string, now: Date): Promise<CodeResult> {
  return undoneWhenEnded(db, async (tx) => {
    await holdAccount(tx, userId);
    const row = await tx.authenticator.findUnique({ where: { userId }, select: { secret: true, confirmedAt: true, shownTo: true, lastStep: true } });
    if (!row || row.confirmedAt || row.shownTo !== sessionId) return { ok: false, status: 409, message: AGAIN };
    const step = matchingStep(unseal(row.secret, userId, authSecret), plainCode(code), now, row.lastStep);
    if (step === null) return { ok: false, status: 422, message: kindOf(code) === "app" ? WRONG.app : SIX_DIGITS };
    const backupCodes = await connect(tx, authSecret, userId, step, now);
    // This also holds the session until everything is saved, so it can't end in between.
    const { count } = await tx.session.updateMany({ where: { id: sessionId, userId, needsCode: false, expiresAt: { gt: now }, user: { status: "ACTIVE" } }, data: { updatedAt: now } });
    if (count !== 1) throw new Ended();
    return { ok: true, backupCodes };
  });
}

/** The session ended just as a right code came in. */
class Ended extends Error {}

/** Nothing is saved then, or an app would be connected whose backup codes nobody saw. */
async function undoneWhenEnded(db: Db, work: (tx: Tx) => Promise<CodeResult>): Promise<CodeResult> {
  try {
    return await db.$transaction(work);
  } catch (error) {
    if (error instanceof Ended) return ENDED;
    throw error;
  }
}

const ENDED: CodeResult = { ok: false, status: 409, message: "Your sign-in ended. Go back to sign in and ask for a new link." };

/** False when the session is gone by now: it ended, or staff removed or suspended the account. */
async function open(tx: Tx, { sessionId, userId }: Waiting, now: Date): Promise<boolean> {
  const { count } = await tx.session.updateMany({ where: { id: sessionId, userId, needsCode: true, expiresAt: { gt: now }, user: { status: "ACTIVE" } }, data: { needsCode: false, expiresAt: new Date(now.getTime() + SESSION_SECONDS * 1000) } });
  return count === 1;
}

/** Counted here and not when the link was used, because nobody is signed in before the code. It never fails, or nobody would see their new backup codes. */
async function signedIn(db: Db, userId: string): Promise<void> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { role: true } }).catch((error: unknown) => {
    logError("events.event.not_saved", { event: "core.user.signed_in" }, error);
    return null;
  });
  if (user?.role) await recordEventSafely(db, "core.user.signed_in", { actorId: userId, subjectId: userId, properties: { method: "magic_link", role: user.role } });
}

export type ResetResult = { ok: true } | { ok: false; status: 403 | 404 | 409; message: string };

/** For someone who lost their phone and their backup codes. They're signed out everywhere, and connect an app again after their next link. */
export async function resetAuthenticator(db: Db, { actorId, userId, note }: { actorId: string; userId: string; note?: string }): Promise<ResetResult> {
  if (actorId === userId) return { ok: false, status: 409, message: "You can't reset your own. Ask another Admin." };
  return db.$transaction(async (tx): Promise<ResetResult> => {
    if (!(await lockFor(tx, ["staff.manage"], actorId, [userId]))) return { ok: false, status: 403, message: NOT_STAFF_NOW };
    const { count } = await tx.authenticator.deleteMany({ where: { userId, confirmedAt: { not: null } } });
    if (count === 0) return { ok: false, status: 404, message: "They have no authenticator app connected." };
    await tx.session.deleteMany({ where: { userId } });
    await writeAudit(tx, { actorId, action: "user.authenticator_reset", targetType: "user", targetId: userId, note });
    return { ok: true };
  });
}
