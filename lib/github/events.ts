// What the platform takes from GitHub's events. Everything else in them stays out: what's written in an issue, a comment or a
// review, names, logins and emails. Pure.

import { z } from "zod";

import { PLATFORM } from "./platform";

const number = z.number().int().nonnegative();
/** GitHub's number for a person or a repo, as text. */
const gitHubId = z.union([number, z.string().min(1).max(60)]).transform(String);
const time = z.iso.datetime({ offset: true }).transform((text) => new Date(text));

const milestone = z.object({ number, title: z.string(), open_issues: number, closed_issues: number, updated_at: time });
const issue = z.object({
  number,
  title: z.string(),
  labels: z.array(z.object({ name: z.string() })).default([]),
  milestone: milestone.nullable(),
  assignees: z.array(z.object({ id: gitHubId })).default([]),
  created_at: time.nullish(),
  closed_at: time.nullable(),
  draft: z.boolean().nullish(),
  state_reason: z.string().nullish(),
  updated_at: time,
  /** Only on a pull request. Before it's merged, the commit is one that GitHub made to try it. */
  merged_at: time.nullish(),
  merge_commit_sha: z.string().nullish(),
  user: z.object({ id: gitHubId, type: z.string().nullish().catch(null) }).nullish(),
  /** The app that someone or something used for it. */
  performed_via_github_app: z.object({ id: gitHubId }).nullish().catch(null),
  /** Only read for the number of the pull request that this one takes back, and for which issues it closes. Its words go nowhere. */
  body: z.string().nullish(),
  /** On an issue event about a pull request. */
  pull_request: z.unknown().optional(),
});
const repo = z.object({ id: gitHubId, full_name: z.string().transform((name) => name.toLowerCase()), private: z.boolean().optional(), /** When the repo itself last changed, also who may see it. */ updated_at: time.nullish().catch(null) });
const onMain = z.object({ repository: repo.extend({ default_branch: z.string() }) });
const alert = z.object({ number, created_at: time, updated_at: time.nullish(), fixed_at: time.nullish(), dismissed_at: time.nullish(), auto_dismissed_at: time.nullish() });
const about = z.object({ action: z.string(), installation: z.object({ id: gitHubId }), repository: repo });

const EVENTS = {
  issues: about.extend({ issue, milestone: milestone.nullish() }),
  pull_request: about.extend({ pull_request: issue, milestone: milestone.nullish() }),
  milestone: about.extend({ milestone }),
  pull_request_review: about.extend({ review: z.object({ id: gitHubId, state: z.string().nullish(), user: z.object({ id: gitHubId }).nullable(), submitted_at: time.nullish() }), pull_request: z.object({ number, user: z.object({ id: gitHubId }).nullable() }) }),
  /** Not the title and not a word of the comment: only which pull request, whose it is, and when. */
  issue_comment: about.extend({ issue: z.object({ number, user: z.object({ id: gitHubId }).nullable(), pull_request: z.unknown().optional() }), comment: z.object({ id: gitHubId, user: z.object({ id: gitHubId, type: z.string().nullish() }).nullable(), created_at: time }) }),
  /** "Blocked by". Each side of it can send one, and then the repo of the other side is in it. Only the numbers are read. */
  issue_dependencies: about.extend({ blocked_issue: z.object({ number }), blocking_issue: z.object({ number }), blocked_issue_repo: z.object({ id: gitHubId }).nullish(), blocking_issue_repo: z.object({ id: gitHubId }).nullish() }),
  workflow_run: about.extend({ ...onMain.shape, workflow_run: z.object({ id: gitHubId, workflow_id: gitHubId, run_attempt: number, name: z.string().nullish(), path: z.string().nullish(), event: z.string(), head_branch: z.string().nullable(), head_sha: z.string(), conclusion: z.string().nullable(), updated_at: time }) }),
  code_scanning_alert: about.extend({ ...onMain.shape, ref: z.string().nullish(), alert }),
  dependabot_alert: about.extend({ alert }),
  installation: z.object({ action: z.string(), installation: z.object({ id: gitHubId }), repositories: z.array(repo).default([]) }),
  installation_repositories: z.object({ action: z.string(), installation: z.object({ id: gitHubId }), repositories_added: z.array(repo).default([]), repositories_removed: z.array(repo).default([]) }),
};

export type Repo = z.infer<typeof repo>;
export type Milestone = { number: number; week: number | null; issues: number; changedAt: Date };
export type Issue = { number: number; pull: boolean; title: string; labels: string[]; milestone: number | null; assigneeIds: string[]; openedAt?: Date; closedAt: Date | null; draft?: boolean; notPlanned: boolean; mergeSha?: string; authorId?: string; reverts?: number | null; closes?: boolean; closing?: number[]; changedAt: Date };
export type Build = { id: string; attempt: number; workflow: string; name: string | null; sha: string; passed: boolean; scan: boolean; endedAt: Date };

export type IssueIn = { repoId: string; number: number };
export type Alert = { kind: "code" | "dependabot"; number: number; openedAt: Date; closedAt: Date | null; changedAt: Date };
export type Change =
  /** `leaves` is the milestone it was just taken off. */
  | { is: "issue"; issue: Issue; milestone: Milestone | null; leaves: Milestone | null }
  | { is: "issue gone"; number: number; leaves: Milestone | null }
  | { is: "milestone"; milestone: Milestone }
  | { is: "milestone gone"; number: number }
  | { is: "review"; id: string; pull: number; reviewerId: string; approved: boolean; submittedAt: Date }
  | { is: "review gone"; id: string }
  | { is: "comment"; id: string; pull: number; authorId: string; at: Date }
  | { is: "comment gone"; id: string }
  /** One issue waits for another, or doesn't anymore. */
  | { is: "block"; on: boolean; blocked: IssueIn; by: IssueIn }
  | { is: "build"; build: Build }
  /** `known` when it says nothing about the main branch, so it only changes one that is kept already. */
  | { is: "alert"; alert: Alert; known: boolean }
  | { is: "alert gone"; kind: Alert["kind"]; number: number };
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

/** What GitHub's Revert button writes on the first line. A pull request in another repo isn't one of ours. */
function revertOf(body: string | null | undefined, repoName: string): number | null {
  const [, repo, pull] = /^Reverts ([\w.-]+\/[\w.-]+)?#(\d{1,9})\b/i.exec(body ?? "") ?? [];
  return pull && (!repo || repo.toLowerCase() === repoName) ? Number(pull) : null;
}

/** Without the comments of a template. One that never ends is text, like on GitHub's own page. Someone else writes this, so it's read once and never again from the start. */
function withoutComments(text: string): string {
  let kept = "";
  for (let at = 0; ; ) {
    const start = text.indexOf("<!--", at);
    const end = start < 0 ? -1 : text.indexOf("-->", start + 4);
    if (end < 0) return kept + text.slice(at);
    kept += text.slice(at, start);
    at = end + 3;
  }
}

/** Whether a pull request has one of the words that make GitHub close an issue when it merges, like "Closes #12", and which ones of its own repo. One that's linked by hand on GitHub isn't in the text. */
function closedBy(body: string | null | undefined, repoName: string): { closes: boolean; closing: number[] } {
  const words = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:([\w.-]+\/[\w.-]+)?#|https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/)(\d{1,9})\b/gi;
  const all = [...withoutComments(body ?? "").matchAll(words)].map(([, short, long, number]) => ({ repo: (short ?? long)?.toLowerCase() ?? repoName, number: Number(number) }));
  return { closes: all.length > 0, closing: [...new Set(all.filter(({ repo }) => repo === repoName).map(({ number }) => number))].slice(0, 20) };
}

/** Who opened it. Our own app only opens an issue for someone on the team, after they saw it, so that's the platform's. A person can use an app too, and that goes by the person. */
function authorOf({ user, performed_via_github_app: via }: z.infer<typeof issue>, pull: boolean, app: string | null): { authorId?: string } {
  if (!user) return {};
  return { authorId: !pull && app !== null && user.type === "Bot" && via?.id === app ? PLATFORM : user.id };
}

function issueChange(action: string, from: z.infer<typeof issue>, pull: boolean, repoName: string, top: z.infer<typeof milestone> | null | undefined, app: string | null): Change {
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
      ...(from.created_at && { openedAt: from.created_at }),
      closedAt: from.closed_at,
      ...(pull && typeof from.draft === "boolean" && { draft: from.draft }),
      notPlanned: from.closed_at !== null && ["not_planned", "duplicate"].includes(from.state_reason ?? ""),
      ...(from.merged_at && from.merge_commit_sha && { mergeSha: from.merge_commit_sha }),
      ...authorOf(from, pull, app),
      ...(pull && { reverts: revertOf(from.body, repoName), ...closedBy(from.body, repoName) }),
      changedAt: from.updated_at,
    },
    milestone: from.milestone && milestoneOf(from.milestone),
    leaves: action === "demilestoned" && top ? milestoneOf(top) : null,
  };
}

/** An issue the way GitHub answers after a change of ours, as if its event had come already. `app` is the ID of our own app. */
export function issueEvent(of: { id: string; name: string; installationId: string }, answer: unknown, app: string | null): GitHubEvent | null {
  const { success, data } = issue.safeParse(answer);
  return success ? { of: "repo", installationId: of.installationId, repo: { id: of.id, full_name: of.name }, change: issueChange("edited", data, data.pull_request !== undefined && data.pull_request !== null, of.name, null, app) } : null;
}

/** How a build ended. One that was skipped or stopped says nothing about main. */
const PASSED: Record<string, boolean> = { success: true, failure: false, timed_out: false, startup_failure: false };

/** Null for a run that isn't of the main branch itself. A pull request from a fork can come from a branch with the same name. */
function buildOf(run: z.infer<(typeof EVENTS)["workflow_run"]>["workflow_run"], main: string): Build | null {
  const passed = PASSED[run.conclusion ?? ""];
  const where = `${run.path ?? ""} ${run.name ?? ""}`;
  if (passed === undefined || run.head_branch !== main || run.event.startsWith("pull_request") || run.path?.startsWith("dynamic/dependabot")) return null;
  return { id: run.id, attempt: run.run_attempt, workflow: run.workflow_id, name: run.name?.trim() || null, sha: run.head_sha, passed, scan: /codeql/i.test(where), endedAt: run.updated_at };
}

function alertOf(kind: Alert["kind"], action: string, { number: at, created_at, updated_at, fixed_at, dismissed_at, auto_dismissed_at }: z.infer<typeof alert>, known = false): Change {
  const closedAt = fixed_at ?? dismissed_at ?? auto_dismissed_at ?? null;
  return { is: "alert", known, alert: { kind, number: at, openedAt: created_at, closedAt: action.includes("reopened") || action === "reintroduced" ? null : closedAt, changedAt: updated_at ?? closedAt ?? created_at } };
}

/** The part of an event that the platform uses. Null for an event it has no use for, and "unreadable" when GitHub's format isn't what we know. `app` is the ID of our own app (write.ts). */
export function readEvent(name: string, payload: unknown, app: string | null): GitHubEvent | null | "unreadable" {
  if (!Object.hasOwn(EVENTS, name)) return null;
  const read = <K extends keyof typeof EVENTS>(kind: K) => (kind === name ? (EVENTS[kind].safeParse(payload) as z.ZodSafeParseResult<z.infer<(typeof EVENTS)[K]>>) : null);
  const inRepo = (data: z.infer<typeof about>, change: Change): GitHubEvent => ({ of: "repo", installationId: data.installation.id, repo: data.repository, change });

  const issues = read("issues");
  if (issues) return issues.success ? inRepo(issues.data, issueChange(issues.data.action, issues.data.issue, issues.data.issue.pull_request !== undefined, issues.data.repository.full_name, issues.data.milestone, app)) : "unreadable";
  const pull = read("pull_request");
  if (pull) return pull.success ? inRepo(pull.data, issueChange(pull.data.action, pull.data.pull_request, true, pull.data.repository.full_name, pull.data.milestone, app)) : "unreadable";
  const stone = read("milestone");
  if (stone) return stone.success ? inRepo(stone.data, stone.data.action === "deleted" ? { is: "milestone gone", number: stone.data.milestone.number } : { is: "milestone", milestone: milestoneOf(stone.data.milestone) }) : "unreadable";
  const reviewed = read("pull_request_review");
  if (reviewed) {
    if (!reviewed.success) return "unreadable";
    const { action, review, pull_request: of } = reviewed.data;
    if (action === "dismissed") return inRepo(reviewed.data, { is: "review gone", id: review.id });
    // Answering on your own pull request makes a review too, and that isn't one.
    if (action !== "submitted" || !review.user || !review.submitted_at || review.user.id === of.user?.id) return null;
    return inRepo(reviewed.data, { is: "review", id: review.id, pull: of.number, reviewerId: review.user.id, approved: review.state?.toLowerCase() === "approved", submittedAt: review.submitted_at });
  }
  const commented = read("issue_comment");
  if (commented) {
    if (!commented.success) return "unreadable";
    const { action, issue: on, comment } = commented.data;
    if (on.pull_request === undefined) return null;
    if (action === "deleted") return inRepo(commented.data, { is: "comment gone", id: comment.id });
    // Nothing for a bot, or for someone who writes on their own.
    if (action !== "created" || !comment.user || comment.user.type === "Bot" || comment.user.id === on.user?.id) return null;
    return inRepo(commented.data, { is: "comment", id: comment.id, pull: on.number, authorId: comment.user.id, at: comment.created_at });
  }
  const depends = read("issue_dependencies");
  if (depends) {
    if (!depends.success) return "unreadable";
    const { action, repository, blocked_issue: blocked, blocking_issue: by, blocked_issue_repo: blockedIn, blocking_issue_repo: byIn } = depends.data;
    const on = action === "blocked_by_added" || action === "blocking_added";
    if (!on && action !== "blocked_by_removed" && action !== "blocking_removed") return null;
    return inRepo(depends.data, { is: "block", on, blocked: { repoId: blockedIn?.id ?? repository.id, number: blocked.number }, by: { repoId: byIn?.id ?? repository.id, number: by.number } });
  }
  const run = read("workflow_run");
  if (run) {
    if (!run.success) return "unreadable";
    const build = run.data.action === "completed" ? buildOf(run.data.workflow_run, run.data.repository.default_branch) : null;
    return build && inRepo(run.data, { is: "build", build });
  }
  const scanned = read("code_scanning_alert");
  if (scanned) {
    if (!scanned.success) return "unreadable";
    const { action, ref, alert: found, repository } = scanned.data;
    // Someone who closes or reopens one by hand does it for every branch.
    if (ref && ref !== `refs/heads/${repository.default_branch}`) return null;
    return inRepo(scanned.data, alertOf("code", action, found, !ref));
  }
  const dependency = read("dependabot_alert");
  if (dependency) {
    // GitHub sends less about one that it withdrew.
    const gone = z.object({ action: z.literal("withdrawn"), alert: z.object({ number }) }).and(about).safeParse(payload);
    if (gone.success) return inRepo(gone.data, { is: "alert gone", kind: "dependabot", number: gone.data.alert.number });
    return dependency.success ? inRepo(dependency.data, alertOf("dependabot", dependency.data.action, dependency.data.alert)) : "unreadable";
  }
  const installed = read("installation");
  if (installed) {
    if (!installed.success) return "unreadable";
    const { action, installation, repositories } = installed.data;
    if (action === "deleted" || action === "suspend") return { of: "app", installationId: installation.id, added: [], removed: "all" };
    return action === "created" || action === "unsuspend" ? { of: "app", installationId: installation.id, added: repositories, removed: [] } : null;
  }
  const repos = read("installation_repositories");
  return repos?.success ? { of: "app", installationId: repos.data.installation.id, added: repos.data.repositories_added, removed: repos.data.repositories_removed } : "unreadable";
}
