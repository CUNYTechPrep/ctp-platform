import { errorResponse, fieldErrorsFrom, jsonResponse, readJson } from "@/lib/api/respond";
import { startTest, stopTest, type FlagResult } from "@/lib/experiments/flag-changes";
import { startTestSchema, stopTestSchema } from "@/lib/experiments/flag-tests";
import { withFlagChanger } from "@/lib/platform/flag-access";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict" } as const;
const answer = (result: FlagResult) => (result.ok ? jsonResponse({ ok: true }) : errorResponse(result.status, CODES[result.status], result.message));

// A/B tests of a feature flag. Whoever may change the flag may start and stop one.

// POST /api/admin/flags/tests: starts one.
export async function POST(request: Request) {
  return withFlagChanger(request, async ({ db, ...by }) => {
    const parsed = startTestSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", parsed.error.issues[0]!.message, fieldErrorsFrom(parsed.error));
    return answer(await startTest(db, by, parsed.data));
  });
}

// PUT /api/admin/flags/tests: stops one, and says what everyone gets.
export async function PUT(request: Request) {
  return withFlagChanger(request, async ({ db, ...by }) => {
    const parsed = stopTestSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick what everyone gets now.");
    return answer(await stopTest(db, by, parsed.data));
  });
}
