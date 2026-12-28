// Whether a webhook really comes from GitHub: it signs each one with the secret of the app. Server only.

import { createHmac, timingSafeEqual } from "node:crypto";

/** `header` is X-Hub-Signature-256, and `body` is the bytes exactly as they came in. */
export function isFromGitHub(secret: string, body: Uint8Array, header: string | null): boolean {
  const given = /^sha256=([\da-f]{64})$/.exec(header ?? "")?.[1];
  if (!secret || !given) return false;
  return timingSafeEqual(Buffer.from(given, "hex"), createHmac("sha256", secret).update(body).digest());
}
