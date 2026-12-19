import { isEmailShaped } from "@/lib/auth/email-shape";
import { kvFromEnv } from "@/lib/auth/runtime";
import { readOutbox } from "@/lib/email";
import { readRuntimeEnv } from "@/lib/env";

// Development only. Returns the last sign-in email sent to an address, including
// its link. Enabled only when DEV_OUTBOX=1, and answers 404 otherwise, so it
// does not show that the route exists. Never enable it on a deployed Worker.
export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request) {
  const env = await readRuntimeEnv();
  if (env.DEV_OUTBOX !== "1") return notFound();

  const email = new URL(request.url).searchParams.get("email") ?? "";
  if (!isEmailShaped(email)) {
    return Response.json({ error: "email is required" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const store = kvFromEnv(env);
  if (!store) return notFound();

  const entry = await readOutbox(store, email);
  if (!entry) return notFound();
  return Response.json(entry, { headers: { "Cache-Control": "no-store" } });
}
