// "All teams" on the Backlog: every open issue of a repo that teams share, for the people on those teams (docs/brainstorm.md). What someone may take is
// decided here and nowhere else, for the page, for the list and right before the change. Pure.

import { z } from "zod";

import type { Size } from "../team-plan/sizes";

/** This repo's labels come from .github/labels.json. */
export const OWN_REPO = "cunytechprep/ctp-platform";
/** One team can't take the whole list in a day. */
export const TAKES_A_DAY = 5;

export const takeSchema = z.strictObject({ teamId: z.string().min(1).max(64), number: z.number().int().positive() });

/** A public repo and the teams that share it. All labels are lowercase. */
export type Sharing = { repoId: string; name: string; teams: { id: string; name: string; labels: string[] }[]; /** Of every team that has or had the repo, in any semester. */ taken: string[] };
export type Looked = { open: boolean; pull: boolean; labels: readonly string[]; assigned: boolean; /** Someone on a team of the repo or on CTP staff opened it, or it has a week. Anyone else can open an issue in a public repo. */ known: boolean };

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
  if (issue.assigned || labels.some((label) => label.startsWith("status:"))) return "Someone has it already.";
  return issue.known ? null : "Nobody on your teams or on CTP staff opened it, so talk to your team about it on GitHub first.";
}

/** `teams` has the ones of now whose issue it is, and nobody's name: who has it stays with that team. */
export type SharedIssue = { number: number; title: string; url: string; size: Size | null; teams: { id: string; name: string }[]; /** Someone can take it. */ free: boolean };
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

export type RepoIssue = Omit<SharedIssue, "teams" | "free"> & Looked;
export function sharedPage(issues: readonly RepoIssue[], sharing: Sharing, teamId: string, url: string): SharedPage {
  const open = issues.filter((one) => one.open && !one.pull);
  const rows = open.flatMap((one): (SharedIssue & { assigned: boolean })[] => {
    const teams = teamsOf(one.labels, sharing).map(({ id, name }) => ({ id, name }));
    const free = whyNotFree(one, sharing) === null;
    return free || teams.length > 0 ? [{ number: one.number, title: one.title, url: one.url, size: one.size, teams, free, assigned: one.assigned }] : [];
  });
  const rank = ({ free, teams }: SharedIssue) => (free ? 0 : teams.some(({ id }) => id === teamId) ? 2 : 1);
  const list = (assigned: boolean) => rows.filter((one) => one.assigned === assigned).sort((a, b) => rank(a) - rank(b) || a.number - b.number).map(({ assigned: _assigned, ...one }): SharedIssue => one);
  return { teamId, team: sharing.teams.find(({ id }) => id === teamId)?.name ?? "", teams: sharing.teams.map(({ id, name }) => ({ id, name })), nobody: list(false), someone: list(true), more: open.length - rows.length, url };
}
