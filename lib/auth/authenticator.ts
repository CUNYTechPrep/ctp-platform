// The code that comes after an email link (docs/auth.md). Someone who has an email link has a session that opens
// nothing yet: loadSession() treats it as signed out. The first time, they connect an authenticator app here. After
// that, they type a code from it, or one of their backup codes. Only then does the session open anything.
//
// The secret is encrypted, backup codes are hashed, and neither is ever logged or shown again.

import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, randomInt } from "node:crypto";

import { recordEventSafely } from "../events/record";
import { writeAudit } from "../admin/write-audit";
import type { Db, Tx } from "./store";
import { base32, matchingStep, newSecret, setUpAddress } from "./totp";

/** How long there is to type a code after the link. */
export const CODE_MINUTES = 15;
export const SESSION_SECONDS = 7 * 24 * 60 * 60;
export const BACKUP_CODES = 10;
/** Wrong codes in a row before a wait. */
export const TRIES = 5;
const [FIRST_WAIT, LONGEST_WAIT] = [15, 24 * 60];
const ISSUER = "CUNY Tech Prep";
/** Without the letters and digits that look like each other. */
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";

/** Who's waiting to type a code, from loadWaiting() in session.ts. */
export type Waiting = { sessionId: string; userId: string; email: string };

export type CodeStep =
  | { kind: "connect"; /** What the QR code says. */ address: string; /** The same secret, to type. */ key: string }
  | { kind: "code" };

export type CodeResult = { ok: true; /** Only right after connecting, and never again. */ backupCodes?: string[]; /** How many are left, after one was used. */ left?: number } | { ok: false; status: 409 | 422 | 429; message: string };

const WRONG = "That code isn't right. Wait for the next one in your app, then type it.";
const AGAIN = "This page is out of date. Reload it, then scan the new QR code.";
const waitWords = (until: Date, now: Date) => {
  const minutes = Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 60_000));
  const time = minutes < 60 ? `${minutes} ${minutes === 1 ? "minute" : "minutes"}` : `${Math.ceil(minutes / 60)} ${minutes <= 60 ? "hour" : "hours"}`;
  return `Too many wrong codes. Wait ${time}, then try again, or ask CTP staff for help.`;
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

const plain = (code: string) => code.toLowerCase().replace(/[\s-]/g, "");
const hashOf = (code: string, userId: string, authSecret: string) => createHmac("sha256", keyFor(authSecret, "backup")).update(`${userId}:${plain(code)}`).digest("base64url");
const newBackupCode = () => {
  const letters = Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  return `${letters.slice(0, 5)}-${letters.slice(5)}`;
};

/** What they see after the link: the QR code the first time, and otherwise a box for the code. */
export async function codeStep(db: Db, authSecret: string, { sessionId, userId, email }: Waiting): Promise<CodeStep> {
  const fresh = () => ({ secret: seal(newSecret(), userId, authSecret), shownTo: sessionId });
  await db.authenticator.createMany({ data: { userId, ...fresh() }, skipDuplicates: true });
  // One that another session was shown and didn't confirm is replaced. So a secret that someone else saw never becomes theirs.
  await db.authenticator.updateMany({ where: { userId, confirmedAt: null, shownTo: { not: sessionId } }, data: fresh() });
  const row = await db.authenticator.findUniqueOrThrow({ where: { userId }, select: { secret: true, confirmedAt: true, shownTo: true } });
  if (row.confirmedAt || row.shownTo !== sessionId) return { kind: "code" };
  const secret = unseal(row.secret, userId, authSecret);
  return { kind: "connect", address: setUpAddress(secret, email, ISSUER), key: base32(secret) };
}

/** Checks a code and opens the session when it's right. The first right code also connects the app. */
export async function enterCode(db: Db, authSecret: string, waiting: Waiting, code: string, now: Date): Promise<CodeResult> {
  const { sessionId, userId } = waiting;
  const result = await db.$transaction(async (tx): Promise<CodeResult> => {
    // One try after the other, so many at once can't get past the limit or use one code twice.
    await tx.$queryRaw`SELECT 1 AS one FROM authenticators WHERE "userId" = ${userId} FOR UPDATE`;
    const row = await tx.authenticator.findUnique({ where: { userId }, select: { secret: true, confirmedAt: true, shownTo: true, lastStep: true, misses: true, waitUntil: true } });
    if (!row || (!row.confirmedAt && row.shownTo !== sessionId)) return { ok: false, status: 409, message: AGAIN };
    if (row.waitUntil && row.waitUntil > now) return { ok: false, status: 429, message: waitWords(row.waitUntil, now) };

    const step = matchingStep(unseal(row.secret, userId, authSecret), code.replace(/\s/g, ""), now, row.lastStep);
    if (!row.confirmedAt) {
      if (step === null) return { ok: false, status: 422, message: WRONG };
      const codes = Array.from({ length: BACKUP_CODES }, newBackupCode);
      await tx.authenticator.update({ where: { userId }, data: { confirmedAt: now, lastStep: step } });
      await tx.backupCode.createMany({ data: codes.map((each) => ({ userId, hash: hashOf(each, userId, authSecret) })) });
      await writeAudit(tx, { actorId: userId, action: "user.authenticator_connected", targetType: "user", targetId: userId });
      return (await open(tx, waiting, now)) ? { ok: true, backupCodes: codes } : ENDED;
    }

    const usedBackup = step === null && (await tx.backupCode.updateMany({ where: { userId, hash: hashOf(code, userId, authSecret), usedAt: null }, data: { usedAt: now } })).count === 1;
    if (step === null && !usedBackup) {
      const misses = row.misses + 1;
      // Every five in a row, and twice as long each time, up to a day.
      const waitUntil = misses % TRIES === 0 ? new Date(now.getTime() + Math.min(LONGEST_WAIT, FIRST_WAIT * 2 ** (misses / TRIES - 1)) * 60_000) : null;
      await tx.authenticator.update({ where: { userId }, data: { misses, waitUntil } });
      return waitUntil ? { ok: false, status: 429, message: waitWords(waitUntil, now) } : { ok: false, status: 422, message: WRONG };
    }
    await tx.authenticator.update({ where: { userId }, data: { misses: 0, waitUntil: null, ...(step === null ? {} : { lastStep: step }) } });
    if (!(await open(tx, waiting, now))) return ENDED;
    return usedBackup ? { ok: true, left: await tx.backupCode.count({ where: { userId, usedAt: null } }) } : { ok: true };
  });
  if (result.ok) await signedIn(db, userId);
  return result;
}

const ENDED: CodeResult = { ok: false, status: 409, message: "Your sign-in ended. Go back to sign in and ask for a new link." };

/** False when the session is gone by now: it ended, or staff removed or suspended the account. */
async function open(tx: Tx, { sessionId, userId }: Waiting, now: Date): Promise<boolean> {
  const { count } = await tx.session.updateMany({ where: { id: sessionId, userId, needsCode: true, expiresAt: { gt: now }, user: { status: "ACTIVE" } }, data: { needsCode: false, expiresAt: new Date(now.getTime() + SESSION_SECONDS * 1000) } });
  return count === 1;
}

/** Counted here and not when the link was used, because nobody is signed in before the code. */
async function signedIn(db: Db, userId: string): Promise<void> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (user?.role) await recordEventSafely(db, "core.user.signed_in", { actorId: userId, subjectId: userId, properties: { method: "magic_link", role: user.role } });
}

export type ResetResult = { ok: true } | { ok: false; status: 404 | 409; message: string };

/** For someone who lost their phone and their backup codes. They're signed out everywhere, and connect an app again after their next link. */
export async function resetAuthenticator(db: Db, { actorId, userId, note }: { actorId: string; userId: string; note?: string }): Promise<ResetResult> {
  if (actorId === userId) return { ok: false, status: 409, message: "You can't reset your own. Ask another Admin." };
  return db.$transaction(async (tx): Promise<ResetResult> => {
    const { count } = await tx.authenticator.deleteMany({ where: { userId, confirmedAt: { not: null } } });
    if (count === 0) return { ok: false, status: 404, message: "They have no authenticator app connected." };
    await tx.session.deleteMany({ where: { userId } });
    await writeAudit(tx, { actorId, action: "user.authenticator_reset", targetType: "user", targetId: userId, note });
    return { ok: true };
  });
}
