import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { readBodyLimited } from "@/lib/api/body";
import { errorResponse, jsonResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { readRuntimeEnv, stringVar } from "@/lib/env";
import { importProblems } from "@/lib/homework/import";
import { parseProblems } from "@/lib/homework/problem-files";

export const dynamic = "force-dynamic";

/** A whole semester with its datasets and its starter code. */
const MAX_BYTES = 16 * 1024 * 1024;

const bodySchema = z.object({
  problems: z.array(z.object({ folder: z.string().max(200), files: z.record(z.string(), z.string()), starterZip: z.base64().transform((text) => new Uint8Array(Buffer.from(text, "base64"))).optional() })).min(1).max(100),
});

// Hashed first, so the comparison takes the same time whatever was sent.
const digest = (text: string) => createHash("sha256").update(text).digest();

// POST /api/admin/homework/import: takes checked problem files from the private
// homework repo and saves them as drafts. It has its own token and no session,
// because a GitHub Action calls it. All of them are saved or none. It can't publish.
export async function POST(request: Request) {
  const token = stringVar(await readRuntimeEnv(), "HOMEWORK_IMPORT_TOKEN");
  if (!token) return errorResponse(404, "not_found", "Importing is off here: HOMEWORK_IMPORT_TOKEN isn't set.");
  const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!timingSafeEqual(digest(given), digest(token))) return errorResponse(401, "unauthenticated", "The import token is missing or wrong.");

  const bytes = await readBodyLimited(request, MAX_BYTES);
  if (!bytes) return errorResponse(413, "too_large", "Send at most 16 MB at a time.");
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return errorResponse(400, "bad_request", "The body isn't JSON.");
  }
  const body = bodySchema.safeParse(json);
  if (!body.success) return errorResponse(422, "validation", "Send { problems: [{ folder, files }] }.");

  const parsed = parseProblems(body.data.problems);
  if (!parsed.ok) return jsonResponse({ error: "validation", message: "Nothing was imported.", errors: parsed.errors }, 422);

  return withAuth(async (_auth, db) => {
    const result = await importProblems(db, parsed.problems);
    if (!result.ok) return jsonResponse({ error: "conflict", message: "Nothing was imported.", errors: { import: result.errors } }, 409);
    return jsonResponse({ problems: result.problems });
  });
}
