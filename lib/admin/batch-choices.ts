// What someone on staff can change for several people at once. Only for the page: every change is checked again. Server only.

import { backendName, maySeeBackend, ownerOf, type Backends } from "../ai/backends";
import { readOwners } from "../ai/owner-rows";
import type { Db } from "../auth/store";
import { goingOn } from "../going-on";
import { can, fellowsOf, staffOf, TRACKS, type Who } from "../permissions";
import { isPast, SEMESTER_NAME, semesterName, termToShow } from "../semesters";
import type { BatchChoices } from "./batch-words";
import { canAny, KEY_PERMISSIONS } from "./scope";

export async function batchChoices(db: Db, { who, userId, backends, now = new Date() }: { who: Who; userId: string; backends: Backends | null; now?: Date }): Promise<BatchChoices> {
  const actor = { id: userId, admin: can(who, "router.accounts") };
  const tracks = TRACKS.filter((track) => can(who, fellowsOf(track)));
  const [owners, cohort, teams] = await Promise.all([
    backends?.state === "ok" ? readOwners(db) : [],
    db.cohort.findFirst({ where: goingOn(now), orderBy: [{ startsOn: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], select: { semesters: { select: { term: true, startsOn: true } } } }),
    tracks.length > 0 ? db.team.findMany({ where: { track: { in: tracks }, cohort: goingOn(now) }, orderBy: { name: "asc" }, select: { id: true, name: true, semester: { select: SEMESTER_NAME }, cohort: { select: { semesters: { select: { term: true, startsOn: true } } } } } }) : [],
  ]);
  const seen = backends?.state === "ok" ? backends.backends.flatMap((one) => (one.account ? [{ one, owned: ownerOf(one, owners) }] : [])).filter(({ owned }) => maySeeBackend(actor, owned)) : [];
  return {
    backends: seen.length === 0 ? null : seen.map(({ one, owned }) => ({ id: one.id, name: backendName(one), why: !one.ready ? "It has no key in the router yet." : owned.kind === "NONE" ? "It needs an owner first." : null })),
    models: canAny(who, KEY_PERMISSIONS),
    tracks,
    teaching: TRACKS.filter((track) => can(who, staffOf(track))),
    term: cohort ? termToShow(cohort.semesters, now) : "SPRING",
    // The semester is read a moment after the team, so one that was just deleted is missing.
    teams: teams.filter(({ semester, cohort: of }) => semester && of && !isPast(semester.term, of.semesters, now)).map(({ id, name, semester }) => ({ id, name, semester: semesterName(semester) })),
  };
}
