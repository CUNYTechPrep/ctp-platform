import { createSearchAPI } from "fumadocs-core/search/server";

import { errorResponse, jsonResponse } from "@/lib/api/respond";
import { isInProgram } from "@/lib/auth/program";
import { getSession } from "@/lib/auth/session";
import { runsLocally } from "@/lib/auth/sign-in-options";
import { DEV_PAGES } from "@/lib/dev-help/pages";
import { plainText } from "@/lib/dev-help/text";
import type { Found } from "@/lib/docs/menu";

export const dynamic = "force-dynamic";

const MAX_QUERY = 100;
const MAX_RESULTS = 12;
const server = createSearchAPI("advanced", {
  indexes: DEV_PAGES.map(({ url, title, description, parts }) => ({
    id: url,
    url,
    title,
    description,
    structuredData: {
      headings: parts.filter(({ id }) => id).map(({ id, title: content }) => ({ id, content })),
      contents: parts.flatMap(({ id, text }) => text.split(/\n\s*\n/).map(plainText).filter(Boolean).map((content) => ({ heading: id || undefined, content }))),
    },
  })),
});

// GET /api/dev-help-search?query=: pages of the development help with these words. Only on your own computer.
export async function GET(request: Request) {
  if (!(await runsLocally())) return errorResponse(404, "not_found", "Not found.");
  if (!(await getSession())) return errorResponse(401, "unauthenticated", "Sign in to search the development help.");
  if (!(await isInProgram())) return errorResponse(403, "forbidden", "The development help is for fellows and staff.");
  const query = (new URL(request.url).searchParams.get("query") ?? "").trim().slice(0, MAX_QUERY);
  if (!query) return jsonResponse([]);
  const found = (await server.search(query)).slice(0, MAX_RESULTS);
  return jsonResponse(found.map(({ id, url, content, type }): Found => ({ id, url, content, type })));
}
