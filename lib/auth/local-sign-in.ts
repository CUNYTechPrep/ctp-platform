// Signing in as a made-up person, for a platform that runs on your own computer
// or in your own GitHub Codespace. `pnpm local` turns it on (docs/local.md).
//
// It can't be on for a deployed Worker. Every one of these has to hold:
// - LOCAL_SIGN_IN is 1. It isn't in any example file or in wrangler.jsonc.
// - The database is on this same computer. A deployed Worker has none, so with
//   such an address no page works there, this one included.
// - The app's own address is this computer or a Codespace.
// - There's no real email, and none of what only staging and production have.

import { createHmac, randomBytes, randomUUID } from "node:crypto";

import { stringVar, type RuntimeEnv } from "../env";
import { SAMPLE_PEOPLE } from "./sample-people";
import type { Db } from "./store";

const DAY = 24 * 60 * 60 * 1000;
const isThisComputer = (host: string) => ["localhost", "127.0.0.1", "[::1]"].includes(host);

function parse(value: string | undefined): URL | null {
  try {
    return value ? new URL(value) : null;
  } catch {
    return null;
  }
}

/** Whether the app and its database are both on this computer or in your Codespace. No header of a request counts, only the app's own settings. */
export function onThisComputer(env: RuntimeEnv): boolean {
  if (stringVar(env, "RESEND_API_KEY") || env.AI || env.VECTORIZE) return false;
  const [app, database] = [parse(stringVar(env, "BETTER_AUTH_URL")), parse(stringVar(env, "DATABASE_URL"))];
  if (!app || !database) return false;
  // ?host= in the address of a database would win over the host in front.
  const localDatabase = isThisComputer(database.hostname) && !database.searchParams.has("host") && !database.searchParams.has("hostaddr");
  return localDatabase && (isThisComputer(app.hostname) || (app.protocol === "https:" && app.hostname.endsWith(".app.github.dev")));
}

export const localSignInOn = (env: RuntimeEnv): boolean => env.LOCAL_SIGN_IN === "1" && onThisComputer(env);

/** A session for one of the made-up people, and the cookie Better Auth would set for it. Null for anyone else. */
export async function signInAsSample(db: Db, env: RuntimeEnv, email: string, now = new Date()): Promise<string | null> {
  if (!localSignInOn(env) || !SAMPLE_PEOPLE.some((person) => person.email === email)) return null;
  const user = await db.user.findUnique({ where: { email }, select: { id: true, status: true } });
  if (user?.status !== "ACTIVE") return null;
  const token = randomBytes(32).toString("base64url");
  await db.session.create({ data: { id: randomUUID(), token, userId: user.id, expiresAt: new Date(now.getTime() + 7 * DAY), userAgent: "local sign-in" } });

  const signature = createHmac("sha256", stringVar(env, "BETTER_AUTH_SECRET") ?? "").update(token).digest("base64");
  const secure = stringVar(env, "BETTER_AUTH_URL")!.startsWith("https:");
  return `${secure ? "__Secure-" : ""}better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${(7 * DAY) / 1000}${secure ? "; Secure" : ""}`;
}
