import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import type { Db } from "@/lib/auth/store";
import { loadHomeworkViewer } from "@/lib/homework/access";
import { deleteSchema, MAX_FOLLOW_UP, MAX_NOTE, noteSchema, tickSchema } from "@/lib/team-notes/notes";
import { deleteNote, loadReader, saveNote, takesNotes, tickFollowUp, type NoteResult, type Reader } from "@/lib/team-notes/service";

export const dynamic = "force-dynamic";

async function withReader(request: Request, fn: (db: Db, reader: Reader, body: unknown) => Promise<NoteResult | null>): Promise<Response> {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to take notes on a team.");
    const reader = await loadReader(db, await loadHomeworkViewer(db, session.user));
    if (!takesNotes(reader)) return errorResponse(404, "not_found", "There's nothing here.");
    const result = await fn(db, reader, await readJson(request));
    if (!result) return errorResponse(422, "validation", `Pick a number from 1 to 5 and write why, in up to ${MAX_NOTE} characters. What to look at next week can have ${MAX_FOLLOW_UP}.`);
    return result.ok ? jsonResponse({ ok: true }) : errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
  });
}

// PUT /api/teaching/team-notes: a TA, an instructor or staff saves their own note about a team, for one week.
export async function PUT(request: Request) {
  return withReader(request, async (db, reader, body) => {
    const wanted = noteSchema.safeParse(body);
    return wanted.success ? saveNote(db, reader, wanted.data) : null;
  });
}

// PATCH /api/teaching/team-notes: ticks off what a note said to look at again, or puts it back.
export async function PATCH(request: Request) {
  return withReader(request, async (db, reader, body) => {
    const wanted = tickSchema.safeParse(body);
    return wanted.success ? tickFollowUp(db, reader, wanted.data) : null;
  });
}

// DELETE /api/teaching/team-notes: takes someone's own note away.
export async function DELETE(request: Request) {
  return withReader(request, async (db, reader, body) => {
    const wanted = deleteSchema.safeParse(body);
    return wanted.success ? deleteNote(db, reader, wanted.data) : null;
  });
}
