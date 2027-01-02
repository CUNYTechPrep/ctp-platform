import { errorResponse, jsonResponse } from "@/lib/api/respond";
import { getSession } from "@/lib/auth/session";
import { DEV_PAGES } from "@/lib/dev-help/pages";
import { searchPages } from "@/lib/dev-help/search";

export const dynamic = "force-dynamic";

const MAX_QUERY = 100;
const MAX_RESULTS = 12;

// GET /api/dev-help-search?query=: pages of Docs with these words, for everyone who's signed in.
export async function GET(request: Request) {
  if (!(await getSession())) return errorResponse(401, "unauthenticated", "Sign in to search the docs.");
  const query = (new URL(request.url).searchParams.get("query") ?? "").slice(0, MAX_QUERY);
  return jsonResponse(searchPages(DEV_PAGES, query, MAX_RESULTS));
}
