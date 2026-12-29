import { writeAudit } from "@/lib/admin/write-audit";
import { sameOriginOrResponse } from "@/lib/api/respond";
import { signInOnStaging } from "@/lib/auth/local-sign-in";
import { AFTER_SIGN_IN } from "@/lib/auth/redirect";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";
import { logError } from "@/lib/observability/log";
import { mayBeSample, sampleCookie, samplesOn } from "@/lib/staging/samples";

// Only on staging: whoever signed in with GitHub becomes one of the made-up people, or themselves again (lib/staging/samples.ts).
// Anywhere else it answers 404, as if it isn't there.
export const dynamic = "force-dynamic";

const say = (status: number, text: string) => new Response(text, { status, headers: { "Cache-Control": "no-store" } });
const go = (cookie: string) => new Response(null, { status: 303, headers: { Location: AFTER_SIGN_IN, "Set-Cookie": cookie, "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const env = await readRuntimeEnv();
  if (!samplesOn(env)) return say(404, "Not found");
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;

  const email = (await request.formData().catch(() => null))?.get("email");
  if (email === "") return go(sampleCookie(env, "", 0));
  // Checked again for every person they pick.
  const session = await withAuth((auth, db) => loadSession(auth, db, request.headers));
  if (!session || !mayBeSample(session.user)) return say(403, "Only people who signed in to staging with GitHub can do this.");
  const cookie = typeof email === "string" ? await signInOnStaging(env, email) : null;
  if (!cookie) return say(422, "That isn't one of the made-up people, or someone changed their account. The next deploy to staging puts them back.");
  try {
    // In staging's own log, before they get the cookie: what a made-up person does only has the made-up name.
    await withAuth((_auth, db) => writeAudit(db, { actorId: session.user.id, action: "user.sample_picked", targetType: "user", targetId: session.user.id, metadata: { sample: email as string } }));
  } catch {
    logError("people.sample.not_written_down");
    return say(503, "We couldn't write down who you picked, so nothing changed. Try again in a minute.");
  }
  return go(cookie);
}
