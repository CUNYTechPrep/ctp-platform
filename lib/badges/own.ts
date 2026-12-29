// A fellow's own advancement page: what whoever decides about their level sees, minus what isn't theirs to read.

import type { Db } from "../auth/store";
import { fellowPlace, type HomeworkViewer } from "../homework/access";
import { loadWeeks } from "../homework/fellow";
import { loadOwnSemesters, type EntrySemester } from "./advocacy";
import { badgesFrom, type Level } from "./badges";
import { kudosBySprint, type SprintKudos } from "./evidence";
import { usesLadder } from "./ladder";
import { toWeekCounts, type WeekCount } from "./weeks";

export type OwnAdvancement = { /** Null for someone who isn't in a section now. */ section: string | null; level: Level; /** Whether their track has the ladder. */ ladder: boolean; weeks: WeekCount[]; /** Whether they gave one kudos each sprint. */ gave: SprintKudos[]; semesters: EntrySemester[]; /** The entry to write now, if there is one. */ entry: string | null };

export async function loadOwnAdvancement(db: Db, { viewer, userId, now }: { viewer: HomeworkViewer; userId: string; now: Date }): Promise<OwnAdvancement> {
  const place = fellowPlace(viewer);
  const [person, homework] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { profile: { select: { publicId: true } }, badges: { select: { kind: true, level: true } } } }),
    place ? loadWeeks(db, place, userId, now) : [],
  ]);
  const semesters = await loadOwnSemesters(db, { id: userId, publicId: person.profile?.publicId ?? "", dropped: viewer.droppedOut === true }, now);
  const open = homework.filter(({ due }) => due === null || due > now).flatMap(({ week, items }) => items.filter(({ kind, progress }) => kind === "ENTRY" && (progress === "started" || progress === "not-started")).map(({ slug }) => `/homework/week/${week}/${slug}`));
  const here = semesters.filter(({ semesterId }) => semesterId === place?.semesterId);
  const weeks = toWeekCounts(homework, here.flatMap(({ thanks }) => thanks), now);
  return {
    section: place?.sectionName ?? null,
    level: badgesFrom(person.badges).level,
    ladder: usesLadder(place?.track),
    weeks,
    gave: place ? kudosBySprint(place.track, weeks, here.flatMap(({ entries }) => entries), now) : [],
    semesters,
    entry: open[0] ?? null,
  };
}
