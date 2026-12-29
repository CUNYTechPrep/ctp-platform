import { z } from "zod";

import { getRouter } from "@/lib/ai/classroom-router";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { nothingHere, withTalker } from "@/lib/homework/fellow-request";
import { HELP_NOTE } from "@/lib/homework/help-note";
import { MAX_DIAGRAMS } from "@/lib/homework/design-limits";
import { MAX_KEPT_CHARS, MAX_KEPT_LINES, MAX_MESSAGE_CHARS, MAX_NOT_PUT_IN, MAX_NOT_PUT_IN_CHARS } from "@/lib/homework/interview-state";
import { talk } from "@/lib/homework/interviewer";
import { MAX_TESTS, TEST_OUTCOMES } from "@/lib/homework/test-run";
import { MAX_CHANGE_CHARS, MAX_CHANGES } from "@/lib/homework/work-changes";

export const dynamic = "force-dynamic";

/** What the page saw change in their work, before one of their lines. */
const changed = z.array(z.string().max(MAX_CHANGE_CHARS)).max(MAX_CHANGES + 1).optional();
const page = {
  changed,
  testRun: z.object({ versionId: z.string().min(1).max(100), codeMark: z.string().max(40), outcomes: z.array(z.enum(TEST_OUTCOMES)).max(MAX_TESTS) }).strict().optional(),
  openedBy: z.string().min(1).max(100),
  toClaude: z.boolean(),
  /** What was said so far. Only their browser has it. */
  kept: z.array(z.object({ position: z.number().int().positive(), text: z.string().max(MAX_KEPT_CHARS), changed }).strict()).max(MAX_KEPT_LINES),
};
const saySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("message"), text: z.string().trim().min(1).max(MAX_MESSAGE_CHARS), notPutIn: z.array(z.string().max(MAX_NOT_PUT_IN_CHARS)).max(MAX_NOT_PUT_IN).optional(), openDiagram: z.number().int().min(1).max(MAX_DIAGRAMS).optional(), ...page }).strict(),
  z.object({ action: z.literal("stuck"), ...page }).strict(),
  // Not strict, because a page that was open before sends how the tests went too.
  z.object({ action: z.literal("done"), ...page }),
]);

// POST /api/homework/items/[id]/chat: a message to the interviewer, or a press
// of "I'm stuck" or "I'm done". Answers with where the chat stands, and what was
// just said for the browser to keep. A TA or an instructor has a chat of their own.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withTalker(request, id, async ({ db, userId, place, looking }) => {
    const say = saySchema.safeParse(await readJson(request));
    if (!say.success) return errorResponse(400, "bad_request", `Write a message of up to ${MAX_MESSAGE_CHARS.toLocaleString("en-US")} characters.`);
    if (say.data.openedBy !== userId) return errorResponse(401, "unauthenticated", "Someone else is signed in now. Reload the page.");
    // A page that showed the interviewer as out never said that anything goes to Claude.
    const router = say.data.toClaude ? await getRouter() : null;
    const said = await talk(db, { place, userId, itemId: id, now: new Date(), looking }, say.data, router, say.data.kept);
    if (said.result === "missing") return nothingHere();
    if (said.result === "busy") return errorResponse(409, "conflict", `Your last message is still waiting for its reply. If you don't have this open in another tab, the reply got lost. Try again in a minute.${say.data.action === "message" ? " What you wrote is still in the box." : ""}`);
    const { interview } = said;
    if (said.result === "not-taken") return jsonResponse({ interview, message: "Your message wasn't sent." }, 409);
    if (said.result === "unavailable") {
      const again = say.data.action === "message" ? "Your message is still in the box, so try again in a minute." : "Try again in a minute.";
      return jsonResponse({ interview, message: `The interviewer can't answer right now. ${again}` }, 503);
    }
    return jsonResponse(said.result === "trouble" ? { interview, help: HELP_NOTE } : { interview, said: said.said, draw: said.draw ?? false, diagram: said.diagram ?? null });
  });
}
