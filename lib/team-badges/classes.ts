// When the classes of a track are. Server only.

import type { Db } from "../auth/store";
import type { Place } from "./access";

/** The classes of a section, or without one of its track: the first section's when there are more. */
export async function classesOf(db: Db, { semesterId, track }: Place, sectionId: string | null = null) {
  const rows = await db.classSession.findMany({ where: { section: { semesterId, track, ...(sectionId && { id: sectionId }) } }, orderBy: { startsAt: "asc" }, select: { week: true, startsAt: true } });
  return rows.filter(({ week }, at) => rows.findIndex((row) => row.week === week) === at).sort((a, b) => a.week - b.week);
}
