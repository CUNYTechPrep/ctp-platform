// Loads the timeline of several teams: for a fellow, the teams that share a project with theirs, and for a track's TAs, instructors and
// staff, all of its teams. What's in another team's private repo never leaves here for a fellow. Server only.

import type { Db } from "../auth/store";
import { plansOnTeam, type BoardPlace } from "../team-badges/access";
import { sprintOf } from "../team-badges/board";
import { classesOf } from "../team-badges/classes";
import { countsFrom, loadRepoWork, type PlannedFeature, type RepoWork } from "../team-badges/milestones";
import { TEAM_BADGES } from "../team-badges/sets";
import { sprintsNow } from "../team-badges/roles";
import { sharedWith } from "../teams/shared-projects";
import { repoOf } from "../github/store";
import type { TrackName } from "../permissions";
import { stateOf, type FeatureState, type Timeline, type TimelineSprint, type TimelineTeam, type Wait } from "./timeline";

const TEAM = { id: true, name: true, track: true, semesterId: true, sectionId: true, repoUrl: true, repoLabels: true, semester: { select: { startsOn: true } } } as const;
type TeamRow = { id: string; name: string; track: TrackName; semesterId: string; sectionId: string | null; repoUrl: string | null; repoLabels: string[]; semester: { startsOn: Date | null } };
type Classes = Awaited<ReturnType<typeof classesOf>>;

const WEEK = 7 * 24 * 60 * 60 * 1000;
/** Each sprint, from the class before it to its last class. One without classes isn't in it. */
async function sprintsOf(db: Db, team: Pick<TeamRow, "track" | "semesterId" | "sectionId">, classes: Classes, now: Date): Promise<TimelineSprint[]> {
  if (!TEAM_BADGES[team.track]) return [];
  return (await sprintsNow(db, team, now)).flatMap(({ sprint, weeks, firstClass, lastClass }) => (firstClass && lastClass ? [{ sprint, from: classes.filter(({ week }) => week < weeks[0]!).at(-1)?.startsAt ?? new Date(firstClass.getTime() - WEEK), until: lastClass }] : []));
}

/** `mayRead` says whether the reader may see what's in that team's repo. The timeline's sprints are the first team's, or the first one's of `section`. */
async function timelineOf(db: Db, teams: readonly TeamRow[], mayRead: (team: TeamRow, repo: RepoWork) => boolean, now: Date, section: string | null = null, /** What waits for what is also about bugs, chores and docs. The teams still only have their features. */ allKinds = false): Promise<Timeline> {
  const places = new Map<string, Promise<{ classes: Classes; sprints: TimelineSprint[] }>>();
  const placeOf = (team: TeamRow) => {
    const key = `${team.track}.${team.sectionId}`;
    if (!places.has(key)) places.set(key, classesOf(db, team, team.sectionId).then(async (classes) => ({ classes, sprints: await sprintsOf(db, team, classes, now) })));
    return places.get(key)!;
  };
  const about = new Map(await Promise.all(teams.map(async (team) => [team.id, await placeOf(team)] as const)));
  const since = new Date(Math.min(...teams.map((team) => countsFrom(team.semester, about.get(team.id)!.classes).getTime())));
  const repos = await loadRepoWork(db, teams, since);
  const read = (team: TeamRow) => { const repo = repos.get(team.id); return repo && mayRead(team, repo) ? repo : null; };

  /** The features of the teams that the reader may read, by repo and number. Two teams can have the same one, and then it's the one of `section`, because the other has other days. */
  const known = new Map<string, { state: FeatureState; feature: Wait["blocked"]; here: boolean }>();
  const rows = teams.map((team): TimelineTeam => {
    const { id, name, track } = team;
    const repo = repos.get(id);
    const { classes, sprints } = about.get(id)!;
    const set = TEAM_BADGES[track];
    if (!repo || !set) return { id, name, is: "none", features: [], unplaced: 0 };
    if (!read(team)) return { id, name, is: "private", features: [], unplaced: 0 };
    let unplaced = 0;
    const here = section !== null && team.sectionId === section;
    const know = ({ number, title, url, week, closed }: PlannedFeature) => {
      const key = `${repo.repoId}#${number}`;
      const due = classes.find((one) => one.week === week)?.startsAt ?? null;
      const state = due ? stateOf(closed, due, now) : closed ? "done" : "open";
      if (!known.has(key) || (here && !known.get(key)!.here)) known.set(key, { state, feature: { id: key, title, url, team: name, teamId: id, due }, here });
      return { key, due, state };
    };
    if (allKinds) repo.others.forEach(know);
    const features = repo.features.flatMap((feature) => {
      const { number, title, url, week, closed } = feature;
      const { key, due, state } = know(feature);
      const from = sprints.find(({ sprint }) => week !== null && sprint === sprintOf(set.sprints, week))?.from;
      if (week === null || !due || !from) {
        if (!closed) unplaced += 1;
        return [];
      }
      return [{ id: key, number, title, url, week, from: from < due ? from : new Date(due.getTime() - WEEK), due, state }];
    });
    return { id, name, is: "shown", features, unplaced };
  });

  const repoIds = [...new Set([...repos.values()].map(({ repoId }) => repoId))];
  const links = repoIds.length === 0 ? [] : await db.gitHubBlock.findMany({ where: { repoId: { in: repoIds }, byRepoId: { in: repoIds } }, orderBy: [{ repoId: "asc" }, { number: "asc" }, { byNumber: "asc" }] });
  const others = links.filter(({ byRepoId, byNumber }) => !known.has(`${byRepoId}#${byNumber}`));
  const issues = others.length === 0 ? [] : await db.gitHubIssue.findMany({ where: { OR: others.map(({ byRepoId: repoId, byNumber: number }) => ({ repoId, number })) }, select: { repoId: true, number: true, title: true, closedAt: true } });
  const waits = links.flatMap((link): Wait[] => {
    const blocked = known.get(`${link.repoId}#${link.number}`);
    if (!blocked || blocked.state === "done") return [];
    const by = known.get(`${link.byRepoId}#${link.byNumber}`);
    if (by) return by.state === "done" ? [] : [{ blocked: blocked.feature, by: { is: "feature", state: by.state, ...by.feature } }];
    const issue = issues.find(({ repoId, number }) => repoId === link.byRepoId && number === link.byNumber);
    if (issue?.closedAt) return [];
    const there = teams.filter(({ id }) => repos.get(id)?.repoId === link.byRepoId);
    const open = there.find((team) => read(team));
    if (!open) return [{ blocked: blocked.feature, by: { is: "hidden", team: there[0]!.name } }];
    return [{ blocked: blocked.feature, by: { is: "other", title: issue?.title ?? `#${link.byNumber}`, url: `${repos.get(open.id)!.url}/issues/${link.byNumber}` } }];
  });
  const inOrder = [...teams.filter(({ sectionId }) => section !== null && sectionId === section), ...teams];
  return { sprints: inOrder.map(({ id }) => about.get(id)!.sprints).find(({ length }) => length > 0) ?? [], now, teams: rows, waits };
}

/** One team and the others of its app that plan here, as the people on it may see them. */
async function appTimeline(db: Db, own: TeamRow, otherIds: string[], now: Date, allKinds = false): Promise<Timeline> {
  const others = otherIds.length === 0 ? [] : await db.team.findMany({ where: { id: { in: otherIds }, plansHere: true }, orderBy: { name: "asc" }, select: TEAM });
  const ownRepo = own.repoUrl && repoOf(own.repoUrl);
  return timelineOf(db, [own, ...others], (team, repo) => !repo.isPrivate || team.id === own.id || (ownRepo !== null && team.repoUrl !== null && repoOf(team.repoUrl) === ownRepo), now, null, allKinds);
}

export type SharedTimeline = { /** The reader's team. */ teamId: string; name: string; about: string; timeline: Timeline };
/** For each team someone is on now that builds an app with others: the teams of that app, their own first. */
export async function loadSharedTimelines(db: Db, userId: string, now: Date): Promise<SharedTimeline[]> {
  const mine = await db.team.findMany({ where: plansOnTeam(userId, now), orderBy: { name: "asc" }, select: TEAM });
  const shared = await sharedWith(db, mine.map(({ id }) => id));
  const all = await Promise.all(
    mine.map(async (own) => {
      const project = shared.get(own.id)?.app;
      if (!project) return [];
      return [{ teamId: own.id, name: project.name, about: project.about, timeline: await appTimeline(db, own, project.others.map(({ id }) => id), now) }];
    }),
  );
  return all.flat();
}

/** What the issues of one team wait for, and what waits for them: in its own repo, and between the teams of its app. Whoever reads it sees what the people on the team see. */
export async function loadTeamWaits(db: Db, teamId: string, now: Date): Promise<Wait[]> {
  const own = await db.team.findUniqueOrThrow({ where: { id: teamId }, select: TEAM });
  const project = (await sharedWith(db, [teamId])).get(teamId)?.app;
  return (await appTimeline(db, own, project?.others.map(({ id }) => id) ?? [], now, true)).waits;
}

export type PlaceTimeline = { place: BoardPlace; sections: { id: string; name: string }[]; /** Null for all of them. */ section: string | null; timeline: Timeline };
/** All teams with a project of a track, or of one section. Whoever calls it has the place from workPlaces(), and those people read every team's plan already. */
export async function loadPlaceTimeline(db: Db, place: BoardPlace, asked: string | null, now: Date): Promise<PlaceTimeline> {
  const { semesterId, track } = place;
  const [sections, teams] = await Promise.all([
    db.section.findMany({ where: { semesterId, track }, orderBy: { slug: "asc" }, select: { id: true, name: true } }),
    db.team.findMany({ where: { semesterId, track, plansHere: true, noProject: false }, orderBy: { name: "asc" }, select: TEAM }),
  ]);
  const section = sections.find(({ id }) => id === asked)?.id ?? null;
  const all = teams.length === 0 ? { sprints: [], now, teams: [], waits: [] } : await timelineOf(db, teams, () => true, now, section);
  if (section === null) return { place, sections, section, timeline: all };
  const here = new Set(teams.filter((team) => team.sectionId === section || team.sectionId === null).map(({ id }) => id));
  const names = new Set(teams.filter(({ id }) => here.has(id)).map(({ name }) => name));
  const shown = all.teams.filter(({ id }) => here.has(id));
  // By the feature too, because two teams of one repo can both have it, and it says the name of only one.
  const features = new Set(shown.flatMap((team) => team.features.map(({ id }) => id)));
  const isHere = ({ id, team }: { id: string; team: string }) => features.has(id) || names.has(team);
  return { place, sections, section, timeline: { ...all, teams: shown, waits: all.waits.filter(({ blocked, by }) => isHere(blocked) || (by.is === "feature" && isHere(by))) } };
}
