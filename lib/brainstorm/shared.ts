// "All teams" on the Backlog: every open issue of a repo that teams share, for the people on those teams (docs/brainstorm.md). What someone may take is
// decided here and nowhere else, for the page, for the list and right before the change. Pure.

import { z } from "zod";

import { LIVE } from "../team-plan/live";
import type { Size } from "../team-plan/sizes";

/** This repo's labels come from .github/labels.json. */
export const OWN_REPO = "cunytechprep/ctp-platform";
/** One team can't take the whole list in a day. */
export const TAKES_A_DAY = 5;
/** Out of the backlog of one team, whoever takes them. */
export const FROM_ONE_TEAM_A_DAY = 3;

export const takeSchema = z.strictObject({ teamId: z.string().min(1).max(64), number: z.number().int().positive() });

/** A public repo and the teams that share it. All labels are lowercase. */
export type Sharing = { repoId: string; name: string; teams: { id: string; name: string; labels: string[] }[]; /** Of every team that has or had the repo, in any semester. */ taken: string[] };
export type SharingTeam = Sharing["teams"][number];
export type Looked = { open: boolean; pull: boolean; labels: readonly string[]; assigned: boolean; /** Someone on a team of the repo or on CTP staff opened it, or it has a week. Anyone else can open an issue in a public repo. */ known: boolean };
/** `held` is true when the team that has it may still need it (take.ts says when). Nobody is told why, because a plan that isn't on GitHub yet stays with its team. */
export type LookedAtTeams = Looked & { held: boolean };

const lower = (labels: readonly string[]) => labels.map((label) => label.toLowerCase());
/** The teams of now whose label it has. */
export const teamsOf = (labels: readonly string[], { teams }: Sharing) => teams.filter((team) => lower(labels).some((label) => team.labels.includes(label)));

/** Why nobody can take this issue, or null. */
export function whyNotFree(issue: Looked, { name, teams, taken }: Sharing): string | null {
  const labels = lower(issue.labels);
  if (issue.pull) return "That's a pull request.";
  if (!issue.open) return "It's closed on GitHub.";
  if (teams.some((team) => team.labels.length === 0)) return "A team in this repo has no label of its own, so we can't tell which issues are free. Ask your staff to add one.";
  // In our own repo each part has such a label, and some belong to nobody yet.
  if (labels.some((label) => taken.includes(label) || (name === OWN_REPO && label.startsWith("module:")))) return "A team has it already.";
  if (issue.assigned || labels.some((label) => label.startsWith("status:") || label === LIVE)) return "Someone has it already.";
  return issue.known ? null : "Nobody on your teams or on CTP staff opened it, so talk to your team about it on GitHub first.";
}

/** The other team that an issue can be taken from, or null. `app` has the teams that build the same app, which are the only ones that take from each other. */
export function takenFrom(issue: LookedAtTeams, sharing: Sharing, teamId: string, app: readonly string[]): SharingTeam | null {
  const [from, ...more] = teamsOf(issue.labels, sharing);
  if (!from || more.length > 0 || from.id === teamId || !app.includes(from.id)) return null;
  // A team without a label can have planned any of them.
  if (sharing.teams.some(({ labels }) => labels.length === 0)) return null;
  if (issue.pull || !issue.open || issue.assigned || issue.held || !issue.known) return null;
  return othersOn(issue.labels, from.labels, sharing).length > 0 ? null : from;
}
/** Labels that say that someone else has it, or that it's under way. `fine` has the ones that don't matter here. */
export const othersOn = (labels: readonly string[], fine: readonly string[], { taken }: Sharing) =>
  lower(labels).filter((label) => !fine.includes(label) && (taken.includes(label) || label === LIVE || ["module:", "status:", "carried over:"].some((start) => label.startsWith(start))));

/** Usernames on GitHub of people on the teams of the repo now (holders.ts). `more`: someone else has it, too. */
export type Holders = { names: string[]; more: boolean };
const LIST = new Intl.ListFormat("en");
/** Empty when nobody has it. */
export const whoHas = ({ names, more }: Holders) => LIST.format([...names, ...(more ? [names.length > 0 ? "someone else" : "Someone else"] : [])]);

/** `teams` has the ones of now whose issue it is. */
export type SharedIssue = { number: number; title: string; url: string; size: Size | null; teams: { id: string; name: string }[]; who: Holders; /** No team has it, so any of them can take it. */ free: boolean; /** Another team of the app has it, and this team can still take it from them. */ moves: boolean };
export type SharedPage = {
  teamId: string;
  team: string;
  teams: { id: string; name: string }[];
  /** Nobody is assigned: what someone can take, then the other teams', and then the own ones. */
  nobody: SharedIssue[];
  someone: SharedIssue[];
  /** How many more are open, without a team that we know. */
  more: number;
  /** All issues on GitHub. */
  url: string;
};

export type RepoIssue = Omit<SharedIssue, "teams" | "free" | "moves"> & LookedAtTeams;
export function sharedPage(issues: readonly RepoIssue[], sharing: Sharing, teamId: string, url: string, app: readonly string[] = []): SharedPage {
  const open = issues.filter((one) => one.open && !one.pull);
  const rows = open.flatMap((one): (SharedIssue & { assigned: boolean })[] => {
    const teams = teamsOf(one.labels, sharing).map(({ id, name }) => ({ id, name }));
    const free = whyNotFree(one, sharing) === null;
    return free || teams.length > 0 ? [{ number: one.number, title: one.title, url: one.url, size: one.size, teams, who: one.who, free, moves: takenFrom(one, sharing, teamId, app) !== null, assigned: one.assigned }] : [];
  });
  const rank = ({ free, moves, teams }: SharedIssue) => (free ? 0 : moves ? 1 : teams.some(({ id }) => id === teamId) ? 3 : 2);
  const list = (assigned: boolean) => rows.filter((one) => one.assigned === assigned).sort((a, b) => rank(a) - rank(b) || a.number - b.number).map(({ assigned: _assigned, ...one }): SharedIssue => one);
  return { teamId, team: sharing.teams.find(({ id }) => id === teamId)?.name ?? "", teams: sharing.teams.map(({ id, name }) => ({ id, name })), nobody: list(false), someone: list(true), more: open.length - rows.length, url };
}
