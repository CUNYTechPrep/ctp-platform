// What everyone in a section ranked, for whoever puts its teams together: the instructors of the track, and its staff.
// It's the one place that reads other people's votes, apart from the names on an instructor's list (list.ts).

import { loadManager, managesTeams } from "../admin/managers";
import type { Db } from "../auth/store";
import { stillHere } from "../cohorts/dropped";
import { can, fellowsOf } from "../permissions";
import { NO_NAME } from "../profiles/name";
import { TERM_SLUGS } from "../semesters";
import { loadDates, OWN_PITCH, pitchItemOf, RANKS, toOwnPitch, toPicks } from "./on-the-list";
import { creditNeedsProject, creditOrder, fromColumns, isOpen, isTheirProject, PREP, type DraftOption, type Off, type PersonsPicks, type Picked, type PicksPage, type PickToRead } from "./rules";
import { sizesOf, usualSizes } from "./sizes";

const PITCHED = { id: true, live: true, title: true, userId: true, solo: true, ...OWN_PITCH, minPeople: true, maxPeople: true, user: { select: { name: true, status: true } } } as const;
const LISTED = { id: true, title: true, hiddenAt: true, sectionId: true, minPeople: true, maxPeople: true } as const;

/** Null when there's no such section, and for anyone who may not change its teams. */
export async function loadPicks(db: Db, userId: string, sectionId: string, now: Date): Promise<PicksPage | null> {
  const manager = await loadManager(db, userId, now);
  const section = manager && (await db.section.findUnique({ where: { id: sectionId }, select: { id: true, name: true, slug: true, cohortId: true, semesterId: true, track: true, prepMin: true, prepMax: true, cohort: { select: { slug: true } }, semester: { select: { term: true } } } }));
  if (!section || !managesTeams(manager, section)) return null;

  const { cohortId, semesterId, track } = section;
  const teaches = manager.teaches.some((place) => place.semesterId === semesterId && place.track === track);
  const place = { sectionId, cohortId, semesterId, track };
  const item = await pitchItemOf(db, place, now);
  const members = await db.sectionMember.findMany({ where: { AND: [{ sectionId, role: "FELLOW", user: { status: "ACTIVE" } }, stillHere(cohortId)] }, select: { userId: true, user: { select: { name: true } } } });
  const here = members.flatMap(({ userId, user }) => (userId && user ? [{ userId, name: user.name.trim() || NO_NAME }] : []));
  const ids = here.map((person) => person.userId);
  const votes = item ? await db.projectVote.findMany({ where: { itemId: item.id, userId: { in: ids } }, select: { userId: true, reason: true, teammates: true, work: true, credit: true, ranks: RANKS } }) : [];
  const voted = votes.flatMap(({ ranks }) => ranks.flatMap(({ pitchId }) => pitchId ?? []));
  // Also what they picked that's off the list by now.
  const pitches = item ? await db.projectPitch.findMany({ where: { itemId: item.id, OR: [{ live: true, userId: { in: ids } }, { id: { in: voted } }] }, orderBy: [{ title: "asc" }, { id: "asc" }], select: PITCHED }) : [];
  const listed = votes.flatMap(({ ranks }) => ranks.flatMap(({ choiceId }) => choiceId ?? []));
  const lines = await db.projectChoice.findMany({ where: { OR: [{ sectionId }, { id: { in: listed } }] }, orderBy: [{ position: "asc" }, { id: "asc" }], select: LISTED });
  const teams = await db.team.findMany({ where: { semesterId, track, OR: [{ sectionId }, { sectionId: null }] }, orderBy: { name: "asc" }, select: { id: true, name: true, noProject: true, sectionId: true, pitchId: true, choiceId: true, _count: { select: { members: { where: { leftAt: null } } } } } });
  const onTeams = await db.teamMember.findMany({ where: { userId: { in: ids }, leftAt: null, team: { semesterId, track } }, orderBy: { team: { name: "asc" } }, select: { userId: true, team: { select: { name: true } } } });
  const { dates } = item ? await loadDates(db, sectionId, item) : { dates: { votes: null } };

  const offOf = (gone: Off | false): Off | null => gone || null;
  const all = new Map<Picked, PickToRead>([
    ...pitches.map((pitch): [Picked, PickToRead] => {
      const key: Picked = `pitch:${pitch.id}`;
      // A closed account's work is for CTP staff only, so here it has no title and no name. The vote for it stays.
      if (pitch.live && pitch.user.status === "CLOSED") return [key, { key, title: "A pitch from an account that's gone", by: null, off: "gone" }];
      return [key, { key, title: pitch.live ? pitch.title : "A pitch that was withdrawn", by: pitch.user.status === "CLOSED" ? null : pitch.user.name.trim() || NO_NAME, off: offOf(!pitch.live ? "withdrawn" : !ids.includes(pitch.userId) ? "away" : pitch.offAt !== null && "hidden") }];
    }),
    ...lines.map((line): [Picked, PickToRead] => {
      const key: Picked = `choice:${line.id}`;
      return [key, { key, title: line.title, by: null, off: offOf(line.sectionId !== sectionId ? "away" : line.hiddenAt !== null && "hidden") }];
    }),
    [PREP.key, { key: PREP.key, title: PREP.title, by: null, off: null }],
  ]);

  const people = here.map(({ userId, name }): PersonsPicks => {
    const ranking = votes.find((one) => one.userId === userId);
    const own = pitches.find((pitch) => pitch.live && pitch.userId === userId);
    const theirs = isTheirProject(toOwnPitch(own));
    // Whatever they ranked before they said so doesn't count.
    const vote = theirs ? undefined : ranking;
    const picks: (Picked | null)[] = theirs ? [`pitch:${own!.id}`] : vote ? toPicks(vote.ranks) : [];
    return {
      userId,
      name,
      picks: picks.map((key) => (key && all.get(key)) ?? null),
      pitched: own !== undefined,
      pitchOff: own !== undefined && own.offAt !== null,
      pitchCredit: own?.credit ?? null,
      theirs,
      creditNeedsProject: creditNeedsProject(picks.slice(0, 1), vote?.credit ?? null),
      vote: vote ? { reason: vote.reason, teammates: vote.teammates, work: vote.work, credit: vote.credit } : null,
      teams: onTeams.filter((on) => on.userId === userId).map(({ team }) => team.name),
    };
  });
  const did = ({ theirs, vote }: PersonsPicks) => theirs || vote !== null;
  const creditOf = ({ theirs, vote }: PersonsPicks) => (theirs ? "YES" : (vote?.credit ?? null));
  // Whoever ranked nothing comes last, because there's nothing to go by yet.
  people.sort((a, b) => Number(did(b)) - Number(did(a)) || creditOrder(creditOf(a)) - creditOrder(creditOf(b)) || a.name.localeCompare(b.name));
  const longest = Math.max(0, ...people.map(({ picks }) => picks.length));
  const placesOf = (key: Picked) => Array.from({ length: longest }, (_, place) => people.filter(({ picks }) => picks[place]?.key === key).length);
  const nameOf = (id: string) => here.find((person) => person.userId === id)?.name ?? null;
  const options: DraftOption[] = [
    ...pitches.filter((pitch) => pitch.live && pitch.offAt === null && ids.includes(pitch.userId)).map((pitch): DraftOption => {
      const [key, about] = [`pitch:${pitch.id}` as const, { solo: pitch.solo, credit: isTheirProject(toOwnPitch(pitch)) }];
      const sizes = sizesOf(key, about, { min: pitch.minPeople, max: pitch.maxPeople });
      return { key, title: pitch.title, by: nameOf(pitch.userId), sizes, usual: usualSizes(key, about), owner: about.credit ? pitch.userId : null, alone: about.solo && sizes.max === 1 ? pitch.userId : null };
    }),
    ...lines.filter((line) => line.sectionId === sectionId && line.hiddenAt === null).map((line): DraftOption => ({ key: `choice:${line.id}`, title: line.title, by: null, sizes: sizesOf(`choice:${line.id}`, null, { min: line.minPeople, max: line.maxPeople }), usual: usualSizes(`choice:${line.id}`, null), owner: null, alone: null })),
    { key: PREP.key, title: PREP.title, by: null, sizes: sizesOf(PREP.key, null, { min: section.prepMin, max: section.prepMax }), usual: usualSizes(PREP.key, null), owner: null, alone: null },
  ];
  return {
    asOf: now.toISOString(),
    section: { id: section.id, name: section.name, slug: section.slug },
    item: item && { title: item.title },
    votesUntil: dates.votes?.toISOString() ?? null,
    votesOpen: isOpen(dates.votes, now),
    people,
    totals: [...all.values()].map((pick) => ({ ...pick, places: placesOf(pick.key) })).filter(({ off, places }) => off === null || places.some((count) => count > 0)),
    options,
    teams: teams.map(({ id, name, noProject, pitchId, choiceId, _count }) => ({ id, name, members: _count.members, noProject, for: fromColumns(pitchId, choiceId, false) })),
    unassigned: teams.filter((team) => team.noProject && team.sectionId === sectionId).map(({ name, _count }) => ({ name, members: _count.members }))[0] ?? null,
    place: { cohortId, term: section.semester.term, track },
    teamsHref: can(manager, fellowsOf(track)) ? `/admin/cohorts/${section.cohort.slug}/teams?semester=${TERM_SLUGS[section.semester.term]}` : "/teaching/teams",
    listHref: teaches ? `/teaching/projects?section=${section.slug}` : null,
  };
}
