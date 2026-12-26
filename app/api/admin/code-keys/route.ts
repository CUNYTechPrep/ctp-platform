import { withStaff } from "@/lib/admin/staff-request";
import { codeKeySchema, setCodeKey } from "@/lib/ai/code-keys";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";

export const dynamic = "force-dynamic";

// POST /api/admin/code-keys: staff only. Says which fellow uses a Claude Code key, by the router's id for it.
export async function POST(request: Request) {
  return withStaff(request, async ({ db, actorId }) => {
    const parsed = codeKeySchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a key and a fellow.");
    const result = await setCodeKey(db, { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
    return jsonResponse({ ok: true });
  });
}
