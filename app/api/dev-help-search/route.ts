import { errorResponse, jsonResponse } from "@/lib/api/respond";
import { isInProgram } from "@/lib/auth/program";
import { getSession } from "@/lib/auth/session";
import { runsLocally } from "@/lib/auth/sign-in-options";
import { DEV_PAGES } from "@/lib/dev-help/pages";
import { searchPages } from "@/lib/dev-help/search";

export const dynamic = "force-dynamic";

const MAX_QUERY = 100;
const MAX_RESULTS = 12;

// GET /api/dev-help-search?query=: pages of the development help with these words. Only on your own computer.
export async function GET(request: Request) {
  if (!(await runsLocally())) return errorResponse(404, "not_found", "Not found.");
  if (!(await getSession())) return errorResponse(401, "unauthenticated", "Sign in to search the development help.");
  if (!(await isInProgram())) return errorResponse(403, "forbidden", "The development help is for fellows and staff.");
  const query = (new URL(request.url).searchParams.get("query") ?? "").slice(0, MAX_QUERY);
  return jsonResponse(searchPages(DEV_PAGES, query, MAX_RESULTS));
}
