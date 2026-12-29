// What the platform takes from GitHub's events. Everything else in them stays out: what's written in an issue, a comment or a
// review, names, logins and emails. Pure.

import { z } from "zod";

const number = z.number().int().nonnegative();
/** GitHub's number for a person or a repo, as text. */
const gitHubId = number.transform(String);
const time = z.iso.datetime({ offset: true }).transform((text) => new Date(text));

const milestone = z.object({ number, title: z.string(), open_issues: number, closed_issues: number, updated_at: time });
const issue = z.object({
  number,
  title: z.string(),
  labels: z.array(z.object({ name: z.string() })).default([]),
  milestone: milestone.nullable(),
  assignees: z.array(z.object({ id: gitHubId })).default([]),
  closed_at: time.nullable(),
  state_reason: z.string().nullish(),
  updated_at: time,
  /** On an issue event about a pull request. */
  pull_request: z.unknown().optional(),
});
const repo = z.object({ id: gitHubId, full_name: z.string().transform((name) => name.toLowerCase()) });
const about = z.object({ action: z.string(), installation: z.object({ id: gitHubId }), repository: repo });

const EVENTS = {
  issues: about.extend({ issue, milestone: milestone.nullish() }),
  pull_request: about.extend({ pull_request: issue, milestone: milestone.nullish() }),
  milestone: about.extend({ milestone }),
  pull_request_review: about.extend({ review: z.object({ id: gitHubId, user: z.object({ id: gitHubId }).nullable(), submitted_at: time.nullish() }), pull_request: z.object({ number, user: z.object({ id: gitHubId }).nullable() }) }),
  installation: z.object({ action: z.string(), installation: z.object({ id: gitHubId }), repositories: z.array(repo).default([]) }),
  installation_repositories: z.object({ action: z.string(), installation: z.object({ id: gitHubId }), repositories_added: z.array(repo).default([]), repositories_removed: z.array(repo).default([]) }),
};

export type Repo = z.infer<typeof repo>;
export type Milestone = { number: number; week: number | null; issues: number; changedAt: Date };
export type Issue = { number: number; pull: boolean; title: string; labels: string[]; milestone: number | null; assigneeIds: string[]; closedAt: Date | null; notPlanned: boolean; changedAt: Date };
export type Change =
  /** `leaves` is the milestone it was just taken off. */
  | { is: "issue"; issue: Issue; milestone: Milestone | null; leaves: Milestone | null }
  | { is: "issue gone"; number: number; leaves: Milestone | null }
  | { is: "milestone"; milestone: Milestone }
  | { is: "milestone gone"; number: number }
  | { is: "review"; id: string; pull: number; reviewerId: string; submittedAt: Date }
  | { is: "review gone"; id: string };
export type GitHubEvent =
  | { of: "repo"; installationId: string; repo: Repo; change: Change }
  /** The app came to these repos, or left them. */
  | { of: "app"; installationId: string; added: Repo[]; removed: Repo[] | "all" };

const LAST_WEEK = 13;
/** The class week in a milestone's title: 5 for "Week 5" or "Week 5: access control". The same as in the TPM brief. */
export function weekOf(title: string): number | null {
  const week = Number(/^\s*week\s+(\d{1,2})\b/i.exec(title)?.[1]);
  return week >= 1 && week <= LAST_WEEK ? week : null;
}

const milestoneOf = ({ number, title, open_issues, closed_issues, updated_at }: z.infer<typeof milestone>): Milestone => ({ number, week: weekOf(title), issues: open_issues + closed_issues, changedAt: updated_at });

function issueChange(action: string, from: z.infer<typeof issue>, pull: boolean, top: z.infer<typeof milestone> | null | undefined): Change {
  if (action === "deleted" || action === "transferred") return { is: "issue gone", number: from.number, leaves: from.milestone && milestoneOf(from.milestone) };
  return {
    is: "issue",
    issue: {
      number: from.number,
      pull,
      title: from.title,
      labels: from.labels.map(({ name }) => name.toLowerCase()),
      milestone: from.milestone?.number ?? null,
      assigneeIds: from.assignees.map(({ id }) => id),
      closedAt: from.closed_at,
      notPlanned: from.closed_at !== null && ["not_planned", "duplicate"].includes(from.state_reason ?? ""),
      changedAt: from.updated_at,
    },
    milestone: from.milestone && milestoneOf(from.milestone),
    leaves: action === "demilestoned" && top ? milestoneOf(top) : null,
  };
}

/** The part of an event that the platform uses. Null for an event it has no use for, and "unreadable" when GitHub's format isn't what we know. */
export function readEvent(name: string, payload: unknown): GitHubEvent | null | "unreadable" {
  if (!Object.hasOwn(EVENTS, name)) return null;
  const read = <K extends keyof typeof EVENTS>(kind: K) => (kind === name ? (EVENTS[kind].safeParse(payload) as z.ZodSafeParseResult<z.infer<(typeof EVENTS)[K]>>) : null);
  const inRepo = (data: z.infer<typeof about>, change: Change): GitHubEvent => ({ of: "repo", installationId: data.installation.id, repo: data.repository, change });

  const issues = read("issues");
  if (issues) return issues.success ? inRepo(issues.data, issueChange(issues.data.action, issues.data.issue, issues.data.issue.pull_request !== undefined, issues.data.milestone)) : "unreadable";
  const pull = read("pull_request");
  if (pull) return pull.success ? inRepo(pull.data, issueChange(pull.data.action, pull.data.pull_request, true, pull.data.milestone)) : "unreadable";
  const stone = read("milestone");
  if (stone) return stone.success ? inRepo(stone.data, stone.data.action === "deleted" ? { is: "milestone gone", number: stone.data.milestone.number } : { is: "milestone", milestone: milestoneOf(stone.data.milestone) }) : "unreadable";
  const reviewed = read("pull_request_review");
  if (reviewed) {
    if (!reviewed.success) return "unreadable";
    const { action, review, pull_request: of } = reviewed.data;
    if (action === "dismissed") return inRepo(reviewed.data, { is: "review gone", id: review.id });
    // Answering on your own pull request makes a review too, and that isn't one.
    if (action !== "submitted" || !review.user || !review.submitted_at || review.user.id === of.user?.id) return null;
    return inRepo(reviewed.data, { is: "review", id: review.id, pull: of.number, reviewerId: review.user.id, submittedAt: review.submitted_at });
  }
  const app = read("installation");
  if (app) {
    if (!app.success) return "unreadable";
    const { action, installation, repositories } = app.data;
    if (action === "deleted" || action === "suspend") return { of: "app", installationId: installation.id, added: [], removed: "all" };
    return action === "created" || action === "unsuspend" ? { of: "app", installationId: installation.id, added: repositories, removed: [] } : null;
  }
  const repos = read("installation_repositories");
  return repos?.success ? { of: "app", installationId: repos.data.installation.id, added: repos.data.repositories_added, removed: repos.data.repositories_removed } : "unreadable";
}
