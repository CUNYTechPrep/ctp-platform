// The six digits an authenticator app shows (RFC 6238): a new code every 30 seconds, from a secret that the app
// and we both have. Every app knows SHA-1 with six digits, and some don't know anything else.
// Pure, apart from the random bytes of a new secret. authenticator.ts keeps the secret and counts the tries.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const STEP_SECONDS = 30;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** 160 bits, as the standard asks for. */
export const newSecret = (): Uint8Array => randomBytes(20);

/** How apps take a secret that's typed (RFC 4648), without the = at the end. */
export function base32(bytes: Uint8Array): string {
  let [text, bits, held] = ["", 0, 0];
  for (const byte of bytes) {
    held = ((held << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      text += LETTERS[(held >> bits) & 31];
    }
  }
  return bits > 0 ? text + LETTERS[(held << (5 - bits)) & 31] : text;
}

export const stepAt = (now: Date): number => Math.floor(now.getTime() / 1000 / STEP_SECONDS);

export function codeAt(secret: Uint8Array, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac("sha1", secret).update(counter).digest();
  const offset = hash[hash.length - 1]! & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/**
 * Which 30 seconds this code is from: now, just before or just after, because clocks differ and typing takes time.
 * Null when it's none of them, or when a code from then or later was used already.
 */
export function matchingStep(secret: Uint8Array, code: string, now: Date, lastStep: number): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = stepAt(now);
  const found = [current, current - 1, current + 1].filter((step) => timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code)));
  return found.find((step) => step > lastStep) ?? null;
}

/** What the QR code says. The app shows the issuer and the email beside the code. */
export function setUpAddress(secret: Uint8Array, email: string, issuer: string): string {
  const query = new URLSearchParams({ secret: base32(secret), issuer, algorithm: "SHA1", digits: "6", period: String(STEP_SECONDS) });
  // Apps read a + as a plus, not as a space.
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?${query.toString().replaceAll("+", "%20")}`;
}
