import { withPermission } from "@/lib/admin/staff-request";
import { errorResponse, fieldErrorsFrom, jsonResponse, readJson } from "@/lib/api/respond";
import { addFlag, changeFlag, type FlagResult } from "@/lib/experiments/flag-changes";
import { flagChangeSchema, newFlagSchema } from "@/lib/experiments/flag-rollout";

export const dynamic = "force-dynamic";

const answer = (result: FlagResult) => (result.ok ? jsonResponse({ ok: true }) : errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message));

// POST /api/admin/flags: adds a feature flag, off for everyone.
export async function POST(request: Request) {
  return withPermission(request, "flags.manage", async ({ db, actorId }) => {
    const parsed = newFlagSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", parsed.error.issues[0]!.message, fieldErrorsFrom(parsed.error));
    return answer(await addFlag(db, actorId, parsed.data));
  });
}

// PUT /api/admin/flags: turns one off, or on for a share of people.
export async function PUT(request: Request) {
  return withPermission(request, "flags.manage", async ({ db, actorId }) => {
    const parsed = flagChangeSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a share from 1 to 100%, and the roles.");
    return answer(await changeFlag(db, actorId, parsed.data));
  });
}
