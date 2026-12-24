import { z } from "zod";

import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { loadHomeworkViewer } from "@/lib/homework/access";
import { answerExcuse } from "@/lib/homework/excuses";
import { nothingHere } from "@/lib/homework/fellow-request";

export const dynamic = "force-dynamic";

/** `askedAt` says which request they read, because a fellow can ask again with another reason. */
const bodySchema = z.object({ approve: z.boolean(), askedAt: z.iso.datetime() }).strict();

// POST /api/homework/excuses/[id]: a TA or an instructor says yes or no to a request.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  const { id } = await params;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to answer this.");
    const viewer = await loadHomeworkViewer(db, session.user);
    if (viewer.places.every(({ role }) => role === "FELLOW")) return nothingHere();
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success) return errorResponse(422, "validation", "Send { approve, askedAt }.");
    const { approve, askedAt } = body.data;
    const result = await answerExcuse(db, viewer, id, { approve, askedAt: new Date(askedAt) }, new Date());
    if (result === "changed") return errorResponse(409, "conflict", "They asked again since you opened this. Read the new reason first.");
    return result === "answered" ? jsonResponse({ approved: approve }) : nothingHere();
  });
}
