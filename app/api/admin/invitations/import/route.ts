import { withPermission } from "@/lib/admin/staff-request";
import { errorResponse, fieldErrorsFrom, jsonResponse, readJson } from "@/lib/api/respond";
import { importPeople } from "@/lib/invitations/import";
import { importSchema } from "@/lib/invitations/schema";
import { mayGiveRole, NOT_THEIRS, PEOPLE_PERMISSIONS } from "@/lib/admin/scope";

export const dynamic = "force-dynamic";

const CODES = { 400: "validation", 403: "forbidden", 409: "conflict" } as const;

// POST /api/admin/invitations/import: staff only. Takes the addresses from a CSV
// file, which the page has already read. With `seen: null` it only answers what
// would happen. Sends no email.
export async function POST(request: Request) {
  return withPermission(request, PEOPLE_PERMISSIONS, async ({ db, actorId, who }) => {
    const parsed = importSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Check the highlighted fields.", fieldErrorsFrom(parsed.error));
    if (!mayGiveRole(who, parsed.data.role)) return errorResponse(403, "forbidden", NOT_THEIRS);
    const result = await importPeople(db, { actorId, values: parsed.data, now: new Date() });
    if (!result.ok) return errorResponse(result.status, CODES[result.status], result.message);
    return jsonResponse({ rows: result.rows, seen: result.seen }, result.saved ? 201 : 200);
  });
}
