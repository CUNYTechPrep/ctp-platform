import { putInTrack, putOnTeam, setTeaching } from "@/lib/admin/batch";
import { batchSchema, MOST_PEOPLE, type BatchResult } from "@/lib/admin/batch-words";
import { idsOf } from "@/lib/admin/people";
import { filtersFor, readPeopleFilters } from "@/lib/admin/people-filters";
import { peopleWhere } from "@/lib/admin/people-search";
import { withPermission } from "@/lib/admin/staff-request";
import { giveBackend } from "@/lib/ai/batch-backend";
import { getCodeUse, readCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { changeModels } from "@/lib/ai/model-grants";
import { forgetRouter, isCheck } from "@/lib/ai/router-answer";
import { backendsRouter, getBackends, withNames } from "@/lib/ai/router-backends";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict", 422: "validation", 502: "unavailable", 503: "unavailable" } as const;

// POST /api/admin/people/batch: puts several people on a model backend, in a track or on a team, or changes which models they may use or what they teach. Everyone on staff can
// ask, and each change checks for each person who may do it, like the routes for one person. With ?check=1 it only
// says who would change and who wouldn't. Only a check takes filters: saving takes the people that it showed.
export async function POST(request: Request) {
  return withPermission(request, "people.view", async ({ db, actorId, who }) => {
    const parsed = batchSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", `Pick up to ${MOST_PEOPLE} people, and what to change.`);
    const [batch, check] = [parsed.data, isCheck(request)];
    let userIds: string[];
    if ("ids" in batch.people) userIds = [...new Set(batch.people.ids)];
    else {
      if (!check) return errorResponse(422, "validation", "Look at who changes first.");
      const allowed = filtersFor(who, (await db.backendOwner.count({ where: { userId: actorId } })) > 0);
      const filters = readPeopleFilters(batch.people.filters, allowed);
      // One that isn't theirs would be left out, and then this would be about more people than they see.
      if (Object.keys(batch.people.filters).some((name) => name !== "q" && !(name in filters))) return errorResponse(403, "forbidden", "Your staff roles don't cover one of these filters.");
      userIds = await idsOf(db, await peopleWhere(db, filters, { who, userId: actorId, router: { ...(filters.key || filters.backend ? { use: await getCodeUse() } : {}), ...(filters.backend ? { backends: await getBackends() } : {}) } }), MOST_PEOPLE + 1);
      if (userIds.length > MOST_PEOPLE) return errorResponse(422, "validation", `That's more than ${MOST_PEOPLE} people. Filter the list first.`);
      if (userIds.length === 0) return errorResponse(409, "conflict", "Nobody fits these filters anymore. Reload the page.");
    }
    const asked = { actorId, userIds, check };
    const result: BatchResult =
      batch.what === "track"
        ? await putInTrack(db, { ...asked, who, term: batch.term, track: batch.track, note: batch.note })
        : batch.what === "team"
          ? await putOnTeam(db, { ...asked, teamId: batch.teamId })
          : batch.what === "teaching"
            ? await setTeaching(db, { ...asked, who, role: batch.role, track: batch.track, add: batch.add })
            : batch.what === "models"
            ? await changeModels(db, routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_SCOPES_TOKEN"), { userIds }, { actorId, who, give: batch.give, take: batch.take, note: batch.note, check }, async () => readCodeUse(await readRuntimeEnv()))
            : await giveBackend(db, await backendsRouter(), { ...asked, who, backend: batch.backend, note: batch.note }, async () => readCodeUse(await readRuntimeEnv()));
    if ((batch.what === "backend" || batch.what === "models") && !check) forgetRouter();
    const named = withNames(result, "warnings" in result || "over" in result ? await getBackends() : { state: "off" });
    if (named.ok) return jsonResponse(named);
    const { status, message, over, people } = named;
    return jsonResponse({ error: CODES[status], message, ...(over ? { over } : {}), ...(people ? { people } : {}) }, status);
  });
}
