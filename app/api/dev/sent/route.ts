import { kvFromEnv } from "@/lib/auth/runtime";
import { canShowSent, readSent, SENT_KINDS } from "@/lib/dev-sent";
import { readRuntimeEnv } from "@/lib/env";

// Your own computer only: the Slack posts and emails that would have gone out in the last hour.
// Anywhere else it answers 404, like an address that isn't there.
export const dynamic = "force-dynamic";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" } });

export async function GET() {
  const env = await readRuntimeEnv();
  if (!canShowSent(env)) return plain("Not found", 404);
  const store = kvFromEnv(env);
  const kept = store ? await Promise.all(SENT_KINDS.map(async (kind) => [kind, await readSent(store, kind)] as const)) : [];
  if (kept.every(([, messages]) => messages.length === 0)) return plain("Nothing went out in the last hour.", 404);
  return plain(JSON.stringify(Object.fromEntries(kept), null, 2), 200);
}
