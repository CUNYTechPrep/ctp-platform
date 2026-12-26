import { sameOriginOrResponse } from "@/lib/api/respond";
import { localSignInOn, signInAsSample } from "@/lib/auth/local-sign-in";
import { AFTER_SIGN_IN, safeNextPath } from "@/lib/auth/redirect";
import { withDb } from "@/lib/db";
import { readRuntimeEnv } from "@/lib/env";

// Only for a platform on your own computer or in your own Codespace: signs in
// as one of the made-up people. Anywhere else it answers 404, as if it isn't
// there (lib/auth/local-sign-in.ts).
export const dynamic = "force-dynamic";

const say = (status: number, text: string) => new Response(text, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const env = await readRuntimeEnv();
  if (!localSignInOn(env)) return say(404, "Not found");
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;

  const form = await request.formData().catch(() => null);
  const email = form?.get("email");
  const cookie = typeof email === "string" ? await withDb((db) => signInAsSample(db, env, email)) : null;
  if (!cookie) return say(422, "That isn't one of the made-up people. Run pnpm db:seed if they're missing.");
  return new Response(null, { status: 303, headers: { Location: safeNextPath(form?.get("next"), AFTER_SIGN_IN), "Set-Cookie": cookie, "Cache-Control": "no-store" } });
}
