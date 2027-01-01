import { readBodyLimited } from "@/lib/api/body";
import { errorResponse, jsonResponse } from "@/lib/api/respond";
import { withDb } from "@/lib/db";
import { readRuntimeEnv, stringVar } from "@/lib/env";
import { readEvent } from "@/lib/github/events";
import { isFromGitHub } from "@/lib/github/signature";
import { keepEvent } from "@/lib/github/store";
import { ownApp } from "@/lib/github/write";
import { logError } from "@/lib/observability/log";

export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 * 1024;

// POST /api/github/webhook: what CTP's read-only GitHub app sends when something changes in a team's repo (docs/github-app.md).
// It has no session: GitHub signs each one with the app's secret. The answer never says which repos the platform knows.
export async function POST(request: Request) {
  const env = await readRuntimeEnv();
  const secret = stringVar(env, "GITHUB_APP_WEBHOOK_SECRET");
  if (!secret) return errorResponse(404, "not_found", "The GitHub app is off here: GITHUB_APP_WEBHOOK_SECRET isn't set.");
  const body = await readBodyLimited(request, MAX_BYTES);
  if (!body) return errorResponse(413, "too_large", "Send at most 2 MB at a time.");
  if (!isFromGitHub(secret, body, request.headers.get("x-hub-signature-256"))) return errorResponse(401, "unauthenticated", "The signature is missing or wrong.");

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return errorResponse(400, "bad_request", "The body isn't JSON.");
  }
  const event = readEvent(request.headers.get("x-github-event") ?? "", payload, ownApp(env));
  if (event === "unreadable") {
    logError("github.event.unreadable");
    return errorResponse(422, "validation", "That isn't an event in the format the platform knows.");
  }
  if (event) await withDb((db) => keepEvent(db, event));
  return jsonResponse({ ok: true });
}
