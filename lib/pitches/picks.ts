// What everyone in a section picked, for whoever puts its teams together: the instructors of the track, and its staff.
// It's the one place that reads other people's votes, apart from the names on an instructor's list (list.ts).

import { loadManager, managesTeams } from "../admin/managers";
import type { Db } from "../auth/store";
import { stillHere } from "../cohorts/dropped";
import { can, fellowsOf } from "../permissions";
import { NO_NAME } from "../profiles/name";
import { TERM_SLUGS } from "../semesters";
import { loadDates, pitchItemOf } from "./on-the-list";
import { creditNeedsProject, creditOrder, fromColumns, isOpen, PREP, ranked, type Off, type PersonsPicks, type Picked, type PicksPage, type PickToRead } from "./rules";

const PITCHED = { id: true, live: true, title: true, userId: true, user: { select: { name: true, status: true } } } as const;
const LISTED = { id: true, title: true, hiddenAt: true, sectionId: true } as const;

/** Null when there's no such section, and for anyone who may not change its teams. */
export async function loadPicks(db: Db, userId: string, sectionId: string, now: Date): Promise<PicksPage | null> {
  const manager = await loadManager(db, userId, now);
  const section = manager && (await db.section.findUnique({ where: { id: sectionId }, select: { id: true, name: true, slug: true, cohortId: true, semesterId: true, track: true, cohort: { select: { slug: true } }, semester: { select: { term: true } } } }));
  if (!section || !managesTeams(manager, section)) return null;

  const { cohortId, semesterId, track } = section;
  const teaches = manager.teaches.some((place) => place.semesterId === semesterId && place.track === track);
  const place = { sectionId, cohortId, semesterId, track };
  const item = await pitchItemOf(db, place, now);
  const members = await db.sectionMember.findMany({ where: { AND: [{ sectionId, role: "FELLOW", user: { status: "ACTIVE" } }, stillHere(cohortId)] }, select: { userId: true, user: { select: { name: true } } } });
  const here = members.flatMap(({ userId, user }) => (userId && user ? [{ userId, name: user.name.trim() || NO_NAME }] : []));
  const ids = here.map((person) => person.userId);
  const votes = item ? await db.projectVote.findMany({ where: { itemId: item.id, userId: { in: ids } }, select: { userId: true, reason: true, teammates: true, work: true, credit: true, firstPitchId: true, firstChoiceId: true, secondPitchId: true, secondChoiceId: true, firstPrep: true, secondPrep: true } }) : [];
  const voted = votes.flatMap(({ firstPitchId, secondPitchId }) => [firstPitchId, secondPitchId]).filter((id) => id !== null);
  // Also what they picked that's off the list by now.
  const pitches = item ? await db.projectPitch.findMany({ where: { itemId: item.id, OR: [{ live: true, userId: { in: ids } }, { id: { in: voted } }] }, orderBy: [{ title: "asc" }, { id: "asc" }], select: PITCHED }) : [];
  const listed = votes.flatMap(({ firstChoiceId, secondChoiceId }) => [firstChoiceId, secondChoiceId]).filter((id) => id !== null);
  const lines = await db.projectChoice.findMany({ where: { OR: [{ sectionId }, { id: { in: listed } }] }, orderBy: [{ position: "asc" }, { id: "asc" }], select: LISTED });
  const teams = await db.team.findMany({ where: { semesterId, track, OR: [{ sectionId }, { sectionId: null }] }, orderBy: { name: "asc" }, select: { id: true, name: true, noProject: true, sectionId: true, _count: { select: { members: { where: { leftAt: null } } } } } });
  const onTeams = await db.teamMember.findMany({ where: { userId: { in: ids }, leftAt: null, team: { semesterId, track } }, orderBy: { team: { name: "asc" } }, select: { userId: true, team: { select: { name: true } } } });
  const { dates } = item ? await loadDates(db, sectionId, item) : { dates: { votes: null } };

  const offOf = (gone: Off | false): Off | null => gone || null;
  const all = new Map<Picked, PickToRead>([
    ...pitches.map((pitch): [Picked, PickToRead] => {
      const key: Picked = `pitch:${pitch.id}`;
      // A closed account's work is for CTP staff only, so here it has no title and no name. The vote for it stays.
      if (pitch.live && pitch.user.status === "CLOSED") return [key, { key, title: "A pitch from an account that's gone", by: null, off: "gone" }];
      return [key, { key, title: pitch.live ? pitch.title : "A pitch that was withdrawn", by: pitch.user.status === "CLOSED" ? null : pitch.user.name.trim() || NO_NAME, off: offOf(!pitch.live ? "withdrawn" : !ids.includes(pitch.userId) && "away") }];
    }),
    ...lines.map((line): [Picked, PickToRead] => {
      const key: Picked = `choice:${line.id}`;
      return [key, { key, title: line.title, by: null, off: offOf(line.sectionId !== sectionId ? "away" : line.hiddenAt !== null && "hidden") }];
    }),
    [PREP.key, { key: PREP.key, title: PREP.title, by: null, off: null }],
  ]);

  const people = here.map(({ userId, name }): PersonsPicks => {
    const own = pitches.find((pitch) => pitch.live && pitch.userId === userId);
    // Each person does one of the two. Someone who did both before that was the rule has their pitch.
    const vote = own ? undefined : votes.find((one) => one.userId === userId);
    const picks = ranked(own ? `pitch:${own.id}` : null, vote ? { first: fromColumns(vote.firstPitchId, vote.firstChoiceId, vote.firstPrep), second: fromColumns(vote.secondPitchId, vote.secondChoiceId, vote.secondPrep) } : null);
    return {
      userId,
      name,
      picks: picks.map((key) => (key && all.get(key)) ?? null),
      pitched: own !== undefined,
      creditNeedsProject: creditNeedsProject(picks, vote?.credit ?? null),
      vote: vote ? { reason: vote.reason, teammates: vote.teammates, work: vote.work, credit: vote.credit } : null,
      teams: onTeams.filter((on) => on.userId === userId).map(({ team }) => team.name),
    };
  });
  const did = ({ pitched, vote }: PersonsPicks) => pitched || vote !== null;
  // Whoever did neither comes last, because there's nothing to go by yet.
  people.sort((a, b) => Number(did(b)) - Number(did(a)) || creditOrder(a.vote?.credit ?? null) - creditOrder(b.vote?.credit ?? null) || a.name.localeCompare(b.name));
  const count = (key: Picked, rank: 0 | 1) => people.filter(({ picks }) => picks[rank]?.key === key).length;
  return {
    section: { id: section.id, name: section.name, slug: section.slug },
    item: item && { title: item.title },
    votesUntil: dates.votes?.toISOString() ?? null,
    votesOpen: isOpen(dates.votes, now),
    people,
    totals: [...all.values()].map((pick) => ({ ...pick, first: count(pick.key, 0), second: count(pick.key, 1) })).filter(({ off, first, second }) => off === null || first + second > 0),
    teams: teams.map(({ id, name, noProject, _count }) => ({ id, name, members: _count.members, noProject })),
    unassigned: teams.filter((team) => team.noProject && team.sectionId === sectionId).map(({ name, _count }) => ({ name, members: _count.members }))[0] ?? null,
    place: { cohortId, term: section.semester.term, track },
    teamsHref: can(manager, fellowsOf(track)) ? `/admin/cohorts/${section.cohort.slug}/teams?semester=${TERM_SLUGS[section.semester.term]}` : "/teaching/teams",
    listHref: teaches ? `/teaching/projects?section=${section.slug}` : null,
  };
}
