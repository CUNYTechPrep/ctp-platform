import { errorResponse, fieldErrorsFrom, jsonResponse, readJson } from "@/lib/api/respond";
import { addFlag, changeFlag, type FlagResult } from "@/lib/experiments/flag-changes";
import { flagChangeSchema, newFlagSchema } from "@/lib/experiments/flag-rollout";
import { withFlagChanger } from "@/lib/platform/flag-access";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict" } as const;
const answer = (result: FlagResult) => (result.ok ? jsonResponse({ ok: true }) : errorResponse(result.status, CODES[result.status], result.message));

// Fellows change every flag that isn't locked, and staff with `flags.manage` those too.

// POST /api/admin/flags: adds a feature flag, off for everyone.
export async function POST(request: Request) {
  return withFlagChanger(request, async ({ db, ...by }) => {
    const parsed = newFlagSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", parsed.error.issues[0]!.message, fieldErrorsFrom(parsed.error));
    return answer(await addFlag(db, by, parsed.data));
  });
}

// PUT /api/admin/flags: turns one off, or on for a share of people.
export async function PUT(request: Request) {
  return withFlagChanger(request, async ({ db, ...by }) => {
    const parsed = flagChangeSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a share from 1 to 100%, and the roles.");
    return answer(await changeFlag(db, by, parsed.data));
  });
}
