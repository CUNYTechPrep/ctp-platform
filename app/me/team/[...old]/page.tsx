import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Where the pages are now that were under a team's page. Everything about a sprint is under Sprint. */
const MOVED: Record<string, string> = {
  people: "/me/team",
  timeline: "/me/team/others",
  standup: "/me/sprint/standup",
  finish: "/me/sprint/finish",
  roles: "/me/sprint",
  "roles/tpm": "/me/sprint/roles/tpm",
  "roles/devops": "/me/sprint/roles/devops",
  "roles/security": "/me/sprint/roles/security",
  "roles/platform": "/me/sprint/roles/platform",
  planning: "/me/sprint/planning",
  "planning/work": "/me/sprint/planning",
  "planning/roles": "/me/sprint/planning/roles",
  "planning/start": "/me/sprint/planning/start",
  plan: "/me/sprint/planning",
  "plan/roles": "/me/sprint/planning/roles",
  "plan/start": "/me/sprint/planning/start",
  brainstorm: "/me/sprint/planning",
  backlog: "/me/sprint/planning",
  "backlog/new": "/me/sprint/planning/new",
};

/** It only says where to go. That page decides who may open it. */
export default async function OldTeamPage({ params, searchParams }: { params: Promise<{ old: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ old }, search] = await Promise.all([params, searchParams]);
  const path = old.join("/");
  const all = search.show === "all";
  // The notes of a week were on the plan once.
  const to = path === "plan" && search.week ? MOVED.standup : path === "backlog" && all ? "/me/sprint/planning/all-teams" : Object.hasOwn(MOVED, path) ? MOVED[path] : null;
  if (!to) notFound();
  const kept = new URLSearchParams(["sprint", "week", "team"].flatMap((name) => { const value = search[name]; return typeof value === "string" ? [[name, value]] : []; }));
  if (path === "timeline" && all) kept.set("show", "all");
  redirect(`${to}${kept.size > 0 ? `?${kept}` : ""}`);
}
