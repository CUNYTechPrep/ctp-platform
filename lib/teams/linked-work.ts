// What a team sees of the work of the teams that staff connected it with: their project, their repo, and the pull requests there that
// could use a review (docs/teams.md, docs/privacy.md). Only from what the GitHub app told us, and never who did something. Server only.

import type { Db } from "../auth/store";
import { repoOf } from "../github/store";
import { loadRepoWork, type RepoWork } from "../team-badges/milestones";
import { sharedWith, type Links, type SharedWith } from "./shared-projects";

export type LinkedPull = { number: number; title: string; url: string; draft: boolean; reviewed: boolean };
export type LinkedTeam = {
  id: string;
  name: string;
  project: string;
  /** Null without one, and for a private repo that isn't the reader's team's too. Without the app on it nobody knows that it's private, and it's here. */
  repoUrl: string | null;
  /** "none": the platform knows nothing about its pull requests. "private": it does, and they stay with that team. */
  is: "none" | "private" | "shown";
  /** The first ones to review. */
  pulls: LinkedPull[];
  /** Every open one. */
  open: number;
};

/** Teams that are connected, and the work of the others. A team that's in an earlier group too is only there with its work. */
export type LinkedGroup = SharedWith & { teams: LinkedTeam[] };
export type LinkedGroups = { /** The app they build together. */ app: LinkedGroup | null; /** The teams they help. */ help: LinkedGroup[] };

const SHOWN = 10;
/** Without a review first, then the ones that have one, then the drafts. The oldest of each comes first: GitHub counts up. */
const place = ({ draft, reviewed }: LinkedPull) => (draft ? 2 : reviewed ? 1 : 0);
const openPulls = ({ pulls }: RepoWork): LinkedPull[] =>
  pulls.filter(({ closed }) => closed === null).map(({ number, title, url, draft, reviewed }) => ({ number, title, url, draft, reviewed })).sort((a, b) => place(a) - place(b) || a.number - b.number);

const othersOf = ({ app, help }: Links) => [...(app ? [app] : []), ...help].flatMap(({ others }) => others.map(({ id }) => id));

/** For each of these teams, the ones it's connected with, by name. `shared` is from sharedWith(), and whoever calls it has checked that the reader is on the team. */
export async function loadLinkedTeams(db: Db, mine: readonly { id: string; repoUrl: string | null }[], shared: ReadonlyMap<string, Links>): Promise<Map<string, LinkedGroups>> {
  const ids = [...new Set([...shared.values()].flatMap(othersOf))];
  if (ids.length === 0) return new Map();
  const teams = await db.team.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, project: true, repoUrl: true, repoLabels: true, partners: { select: { userId: true }, take: 1 } } });
  // Nothing about a partner's repo, whatever is still there. Every review counts here, also one from before the semester.
  const repos = await loadRepoWork(db, teams.filter(({ partners }) => partners.length === 0), new Date(0));
  return new Map(
    mine.map((own) => {
      const { app, help } = shared.get(own.id) ?? { app: null, help: [] };
      // The app comes first, and nobody finds the same pull requests twice.
      const seen = new Set<string>();
      const work = ({ id }: { id: string }): LinkedTeam[] => {
        if (seen.has(id)) return [];
        seen.add(id);
        const team = teams.find((one) => one.id === id);
        if (!team) return [];
        const { name, project, repoUrl } = team;
        const repo = repos.get(id);
        if (!repo) return [{ id, name, project, repoUrl, is: "none", pulls: [], open: 0 }];
        // The same rule as the timeline's.
        const theirsToo = own.repoUrl !== null && repoUrl !== null && repoOf(own.repoUrl) === repoOf(repoUrl);
        if (repo.isPrivate && !theirsToo) return [{ id, name, project, repoUrl: null, is: "private", pulls: [], open: 0 }];
        const pulls = openPulls(repo);
        return [{ id, name, project, repoUrl, is: "shown", pulls: pulls.slice(0, SHOWN), open: pulls.length }];
      };
      const group = (one: SharedWith): LinkedGroup => ({ ...one, teams: one.others.flatMap(work) });
      return [own.id, { app: app && group(app), help: help.map(group) }] as const;
    }),
  );
}

/** The repos of the teams that these are connected with now, as owner/name. Not a partner's. For finding what a fellow reviewed there, and only for that fellow. */
export async function linkedRepos(db: Db, teamIds: readonly string[]): Promise<string[]> {
  const shared = await sharedWith(db, teamIds);
  const ids = [...shared.values()].flatMap(othersOf);
  if (ids.length === 0) return [];
  const teams = await db.team.findMany({ where: { id: { in: ids }, repoUrl: { not: null }, partners: { none: {} } }, select: { repoUrl: true } });
  return [...new Set(teams.map(({ repoUrl }) => repoOf(repoUrl!)))];
}
