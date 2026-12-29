// Changes several people at once from the People page. Each change goes through the function that the pages for one
// person use, so the rules, the locks and the audit entries are the same. A look first runs that same function and takes
// everything back, so it can't say something else than saving does. Server only.

import type { Db, Tx } from "../auth/store";
import { setTrack } from "../cohorts/service";
import { goingOn } from "../going-on";
import { can, fellowsOf, staffOf, TRACK_LABELS, type TrackName, type Who } from "../permissions";
import { rolesOf } from "../roles";
import { NOT_DECIDED, trackIn, type TermName } from "../semesters";
import { sameTeaching, storedTeaching, TEACHING, tidyTeaching, type TeachingRole } from "../teaching";
import { setTeamMember } from "../teams/service";
import { MOST_ON_A_TEAM, MOST_TEACHING, reasonOnly, type BatchPlan, type BatchResult } from "./batch-words";
import { loadManager, managesTeams } from "./managers";
import { signsOut } from "./role-change";
import { changeTeaching } from "./teaching";
import { teachingInWords, withTeaching } from "./teaching-change";

type Asked = { actorId: string; userIds: readonly string[]; check: boolean; now?: Date };
type Result = { ok: true } | { ok: false; message: string };

/** Runs a change and takes all of it back. */
export async function tryOut<T>(db: Db, run: (db: Db) => Promise<T>): Promise<T> {
  class Undo extends Error {}
  // These functions only ever start one transaction, and that one is undone.
  const only = {
    $transaction: async (work: (tx: Tx) => Promise<unknown>) => {
      let result: unknown;
      try {
        await db.$transaction(async (tx) => {
          result = await work(tx);
          throw new Undo();
        });
      } catch (error) {
        if (!(error instanceof Undo)) throw error;
      }
      return result;
    },
  };
  return run(only as unknown as Db);
}

const NOT_YOURS = (message: string) => ({ ok: false, status: 403, message: `${message} Nothing changed.` }) as const;
const nameOf = ({ name, email }: { name: string; email: string }) => name.trim() || email;
const PERSON = { id: true, name: true, email: true } as const;
const BY_NAME = [{ name: "asc" as const }, { id: "asc" as const }];
const people = (userIds: readonly string[]) => ({ id: { in: [...userIds] }, status: { not: "CLOSED" as const } });

/** Puts fellows in a track for one semester of the cohort they're in. */
export async function putInTrack(db: Db, { actorId, who, userIds, check, term, track, note, now = new Date() }: Asked & { who: Who; term: TermName; track: TrackName; note?: string }): Promise<BatchResult> {
  // Whoever doesn't look after this track doesn't read here who's in it.
  if (!can(who, fellowsOf(track))) return NOT_YOURS("Only the staff of that track can put fellows in it.");
  const rows = await db.user.findMany({
    where: people(userIds),
    orderBy: BY_NAME,
    select: { ...PERSON, cohortMemberships: { where: { role: "FELLOW", droppedAt: null, cohort: goingOn(now) }, select: { cohortId: true, tracks: { select: { track: true, semester: { select: { term: true } } } } } } },
  });
  const plans = rows.map(({ cohortMemberships: places, ...person }): BatchPlan & { cohortId: string | null; from: TrackName | null } => {
    const [place] = places;
    const from = place ? trackIn(place, term) : null;
    const skip = !place ? "They aren't a fellow in a cohort that's going on." : places.length > 1 ? "They're in two cohorts. Do this on the page of the right one." : from === track ? "They're in it already." : null;
    return { id: person.id, name: nameOf(person), now: places.length === 1 ? (from ? TRACK_LABELS[from] : NOT_DECIDED) : null, skip, cohortId: place?.cohortId ?? null, from };
  });
  // The ones who come from the same place change together, or not at all.
  const groups = new Map<string, typeof plans>();
  for (const plan of plans.filter(({ skip }) => skip === null)) groups.set(`${plan.cohortId} ${plan.from}`, [...(groups.get(`${plan.cohortId} ${plan.from}`) ?? []), plan]);
  for (const group of groups.values()) {
    const { cohortId, from } = group[0]!;
    const change = (on: Db): Promise<Result> => setTrack(on, { actorId, cohortId: cohortId!, term, userIds: group.map(({ id }) => id), from, to: track, note });
    const result = await (check ? tryOut(db, change) : change(db));
    if (!result.ok) for (const plan of group) Object.assign(plan, { skip: reasonOnly(result.message), now: null });
  }
  return { ok: true, people: plans.map(({ id, name, now: before, skip }) => ({ id, name, now: before, skip })) };
}

/** Puts fellows on one team. A team they're on already stays. */
export async function putOnTeam(db: Db, { actorId, userIds, check, teamId, now = new Date() }: Asked & { teamId: string }): Promise<BatchResult> {
  if (userIds.length > MOST_ON_A_TEAM) return { ok: false, status: 422, message: `That's more people than a team has. Pick up to ${MOST_ON_A_TEAM}.` };
  const team = await db.team.findFirst({ where: { id: teamId, cohort: goingOn(now) }, select: { semesterId: true, track: true, cohortId: true } });
  if (!team) return { ok: false, status: 404, message: "There's no such team." };
  const manager = await loadManager(db, actorId, now);
  if (!manager || !managesTeams(manager, team)) return NOT_YOURS("Only whoever looks after that team can put fellows on it.");
  const rows = await db.user.findMany({ where: people(userIds), orderBy: BY_NAME, select: { ...PERSON, teams: { where: { leftAt: null, team: { semesterId: team.semesterId } }, select: { teamId: true, team: { select: { name: true } } } } } });
  const plans: BatchPlan[] = [];
  for (const { teams, ...person } of rows) {
    const change = (on: Db): Promise<Result> => setTeamMember(on, { actorId, now, teamId, userId: person.id, member: true });
    const result: Result = teams.some((one) => one.teamId === teamId) ? { ok: false, message: "They're on it already." } : await (check ? tryOut(db, change) : change(db));
    const isOn = teams.some((one) => one.teamId === teamId);
    plans.push({ id: person.id, name: nameOf(person), now: result.ok || isOn ? teams.map((one) => one.team.name).join(", ") || "No team" : null, skip: result.ok ? null : reasonOnly(result.message) });
  }
  return { ok: true, people: plans };
}

/** Makes people an instructor or a TA of one track, or takes that away. What else they teach stays. */
export async function setTeaching(db: Db, { actorId, who, userIds, check, role, track, add }: Asked & { who: Who; role: TeachingRole; track: TrackName; add: boolean }): Promise<BatchResult> {
  if (userIds.length > MOST_TEACHING) return { ok: false, status: 422, message: `That's more people than teach a track. Pick up to ${MOST_TEACHING}.` };
  if (!can(who, staffOf(track))) return NOT_YOURS(`Only the people who manage ${TRACK_LABELS[track].toLowerCase()} staff can do this.`);
  const rows = await db.user.findMany({ where: people(userIds), orderBy: BY_NAME, select: { ...PERSON, role: true, extraRoles: true, teachingTracks: TEACHING } });
  const plans: BatchPlan[] = [];
  for (const { teachingTracks, role: first, extraRoles, ...person } of rows) {
    const roles = rolesOf({ role: first, extraRoles });
    const from = storedTeaching(roles, teachingTracks);
    const to = tidyTeaching({ ...from, [role]: add ? [...from[role], track] : from[role].filter((each) => each !== track) });
    const same = sameTeaching(from, to);
    const change = (on: Db): Promise<Result> => changeTeaching(on, { actorId, userId: person.id, from, to });
    const result: Result = same ? { ok: false, message: add ? "They have it already." : "They don't have it." } : await (check ? tryOut(db, change) : change(db));
    const now = `${teachingInWords(from) || "Nothing"}${!same && signsOut(roles, withTeaching(roles, to)) ? ". They'll be signed out" : ""}`;
    plans.push({ id: person.id, name: nameOf(person), now: result.ok ? now : null, skip: result.ok ? null : reasonOnly(result.message) });
  }
  return { ok: true, people: plans };
}
