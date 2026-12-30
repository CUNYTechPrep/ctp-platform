// What helps whoever has a role, for the whole team to open: how main is doing, whether the security checks run, and which shared code waits for a
// review. It's read from the same builds, alerts and pull requests as the badge (role-checks.ts), and it never says who did something. Pure.

import type { RoleBadgeKind } from "../badges/badges";
import { waitingOn } from "../team-plan/rules";
import type { Build, Pull, RoleRepo } from "./role-checks";

export type HelperRepo = Omit<RoleRepo, "builds" | "pulls"> & { builds: (Build & { id: string; /** Of the workflow. `workflow` is only its number. */ name: string | null })[]; pulls: (Pull & { title: string; draft: boolean })[] };
type Link = { number: number; title: string; url: string };
export type OpenPull = Link & { waits: string; /** Null in a repo of the team's own. */ own: boolean | null };
export type RedTime = { workflow: string; url: string; from: Date; /** Null while it's still red. */ fixed: Date | null; /** Came from a pull request of the team's. Null in a repo of the team's own. */ own: boolean | null };
export type RoleHelper =
  | { role: "TPM" }
  | { role: "DEVOPS"; url: string; main: "green" | "red" | "unknown"; /** When the team's next class starts. */ nextClass: Date | null; since: Date; red: RedTime[]; latest: { workflow: string; passed: boolean; at: Date; url: string }[] }
  | { role: "SECURITY"; url: string; scan: { at: Date; passed: boolean } | null; /** Null in a repo that teams share. */ alerts: { kind: "code" | "dependencies"; open: number; since: Date }[] | null; pulls: OpenPull[] | null }
  | { role: "PLATFORM"; url: string; since: Date; open: OpenPull[]; merged: (Link & { at: Date })[] };

const byTime = (a: { endedAt: Date }, b: { endedAt: Date }) => a.endedAt.getTime() - b.endedAt.getTime();
const LATEST = 5;
const nameOf = ({ name }: { name: string | null }) => name ?? "A workflow";

/** Each time a workflow went red on main, until its next green run. */
export function redTimes({ builds, shared, ownCommits, url }: Pick<HelperRepo, "builds" | "shared" | "ownCommits" | "url">, now: Date): RedTime[] {
  const times: RedTime[] = [];
  const red = new Map<string, RedTime>();
  for (const { id, workflow, name, passed, sha, endedAt } of builds.filter((build) => build.endedAt <= now).sort(byTime)) {
    const before = red.get(workflow);
    if (passed && before) {
      before.fixed = endedAt;
      red.delete(workflow);
    } else if (!passed && !before) {
      const time: RedTime = { workflow: nameOf({ name }), url: `${url}/actions/runs/${id}`, from: endedAt, fixed: null, own: shared ? ownCommits.has(sha) : null };
      times.push(time);
      red.set(workflow, time);
    }
  }
  return times;
}

function openPulls({ pulls, reviews, shared, url }: HelperRepo): OpenPull[] {
  const open = pulls.filter(({ isOpen, sharedCode }) => isOpen && sharedCode).map(({ number, title, draft, own }): OpenPull => {
    const its = reviews.filter(({ pull }) => pull === number);
    const waits = waitingOn({ number, draft, reviewed: its.length > 0, approved: its.some(({ approved }) => approved) }).join(", ") || "reviewed, and not approved yet";
    return { number, title, url: `${url}/pull/${number}`, waits, own: shared ? own : null };
  });
  // The team's own come first, and then the oldest.
  return open.sort((a, b) => Number(b.own) - Number(a.own) || a.number - b.number);
}

/** `from` is the start of the sprint that the page is about. Null for Platform in a repo of the team's own, where no other team uses the code. */
export function roleHelper(role: RoleBadgeKind, repo: HelperRepo, from: Date, now: Date, nextClass: Date | null = null): RoleHelper | null {
  const { url, shared } = repo;
  if (role === "TPM") return { role };
  if (role === "PLATFORM") {
    if (!shared) return null;
    const merged = repo.pulls.filter((pull): pull is typeof pull & { mergedAt: Date } => pull.sharedCode && pull.mergedAt !== null && pull.mergedAt > from && pull.mergedAt <= now);
    return { role, url, since: from, open: openPulls(repo), merged: merged.sort((a, b) => b.mergedAt.getTime() - a.mergedAt.getTime()).slice(0, LATEST).map(({ number, title, mergedAt }) => ({ number, title, url: `${url}/pull/${number}`, at: mergedAt })) };
  }
  const builds = repo.builds.filter(({ endedAt }) => endedAt <= now).sort((a, b) => byTime(b, a));
  if (role === "SECURITY") {
    const scan = builds.find((build) => build.scan);
    const open = repo.alerts.filter(({ closedAt }) => closedAt === null);
    const alerts = (["code", "dependencies"] as const).flatMap((kind) => {
      const its = open.filter((alert) => (alert.kind === "code") === (kind === "code"));
      return its.length > 0 ? [{ kind, open: its.length, since: new Date(Math.min(...its.map(({ openedAt }) => openedAt.getTime()))) }] : [];
    });
    return { role, url, scan: scan ? { at: scan.endedAt, passed: scan.passed } : null, alerts: shared ? null : alerts, pulls: shared ? openPulls(repo) : null };
  }
  const red = redTimes(repo, now);
  return {
    role, url, nextClass, since: from,
    main: builds.length === 0 ? "unknown" : red.some(({ fixed }) => fixed === null) ? "red" : "green",
    red: red.filter(({ from: at, fixed }) => at > from || fixed === null || fixed > from).sort((a, b) => b.from.getTime() - a.from.getTime()),
    latest: builds.slice(0, LATEST).map(({ id, name, passed, endedAt }) => ({ workflow: nameOf({ name }), passed, at: endedAt, url: `${url}/actions/runs/${id}` })),
  };
}
