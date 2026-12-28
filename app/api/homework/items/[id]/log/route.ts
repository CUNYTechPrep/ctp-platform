import { z } from "zod";

import { getRouter } from "@/lib/ai/classroom-router";
import { readBodyLimited } from "@/lib/api/body";
import { errorResponse, jsonResponse } from "@/lib/api/respond";
import { MAX_LOG_CHARS, MIN_LOG_CHARS } from "@/lib/homework/ai-log";
import { PICKED_FROM } from "@/lib/homework/entry";
import { nothingHere, withFellow } from "@/lib/homework/fellow-request";
import { LOGS_A_DAY, readLog } from "@/lib/homework/read-log";

export const dynamic = "force-dynamic";

/** JSON can take six bytes for one character. */
const MAX_BYTES = MAX_LOG_CHARS * 6 + 1_000;
const bodySchema = z.object({ openedBy: z.string().min(1).max(100), log: z.string().trim().min(MIN_LOG_CHARS).max(MAX_LOG_CHARS), /** Which kind of chat it is. */ from: z.enum(PICKED_FROM).default("session") }).strict();
const OUT = "The helper can't answer right now. Try again in a minute.";

// POST /api/homework/items/[id]/log: suggests moments from a log or a homework chat
// for the weekly entry. It isn't saved, and nothing here writes any of it to a server log.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    const bytes = await readBodyLimited(request, MAX_BYTES);
    if (!bytes) return errorResponse(413, "too_large", "That's too long. Cut it down to the part you want to talk about.");
    let json: unknown;
    try {
      json = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return errorResponse(400, "bad_request", "The body isn't JSON.");
    }
    const body = bodySchema.safeParse(json);
    if (!body.success) return errorResponse(422, "validation", `Send between ${MIN_LOG_CHARS} and ${MAX_LOG_CHARS.toLocaleString("en-US")} characters.`);
    if (body.data.openedBy !== userId) return errorResponse(401, "unauthenticated", "Someone else is signed in now. Reload the page.");
    const router = await getRouter();
    if (!router) return errorResponse(503, "unavailable", OUT);
    const read = await readLog(db, { place, userId, itemId: id, now: new Date() }, body.data.log, router, body.data.from);
    if (read.result === "missing") return nothingHere();
    if (read.result === "limit") return errorResponse(409, "conflict", `That's all ${LOGS_A_DAY} for today. They come back tomorrow.`);
    return read.result === "ok" ? jsonResponse({ advice: read.advice }) : errorResponse(503, "unavailable", OUT);
  });
}
