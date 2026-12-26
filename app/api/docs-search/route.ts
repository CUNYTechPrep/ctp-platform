import { createFromSource } from "fumadocs-core/search/server";

import { errorResponse, jsonResponse } from "@/lib/api/respond";
import { onlyOpen, type Found } from "@/lib/docs/menu";
import { loadMenu } from "@/lib/docs/load-menu";
import { source } from "@/lib/docs/source";

export const dynamic = "force-dynamic";

const MAX_QUERY = 100;
const MAX_RESULTS = 12;
const server = createFromSource(source);

// GET /api/docs-search?query=: help pages with these words, out of the ones in this person's menu.
export async function GET(request: Request) {
  const menu = await loadMenu();
  if (!menu) return errorResponse(401, "unauthenticated", "Sign in to search the help pages.");
  const query = (new URL(request.url).searchParams.get("query") ?? "").trim().slice(0, MAX_QUERY);
  if (!query) return jsonResponse([]);
  const found = onlyOpen(await server.search(query), menu).slice(0, MAX_RESULTS);
  return jsonResponse(found.map(({ id, url, content, type }): Found => ({ id, url, content, type })));
}
