import { isOnStaff } from "@/lib/permissions";
import { boardPlaces } from "@/lib/team-badges/access";
import { loadBoard } from "@/lib/team-badges/service";
import { workPlaces } from "@/lib/team-badges/work";

import { openPage } from "../open-page";

export type BoardSearch = Promise<{ sprint?: string | string[]; board?: string | string[] }>;

/** The board that both pages show. An address with something else in it opens the first one. */
export async function openBoard(searchParams: BoardSearch) {
  const { sprint, board } = await searchParams;
  return openPage("/me/teams", async (db, { viewer, reader, userId, now }) => {
    const places = await boardPlaces(db, viewer, isOnStaff(reader), now);
    // The menu has this page only for someone with a place.
    const place = places.find(({ id }) => id === board) ?? places[0]!;
    return { places, work: (await workPlaces(db, viewer, reader, now)).some(({ id }) => id === place.id), board: await loadBoard(db, place, { userId, asked: typeof sprint === "string" && /^\d{1,2}$/.test(sprint) ? Number(sprint) : null, now }) };
  });
}
