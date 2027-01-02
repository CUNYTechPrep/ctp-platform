// The link that a Slack post or an email may have: a page of the platform from this list, and nothing else.
//
// Not in it: pages with a token in the address, sign-in, the API, and pages about one person. A new page of
// yours goes in here once it exists, as its folder in app/.

import { CLASS_PAGES } from "./class-docs/parts";
import { looksLike, ROW_ID } from "./observability/private";

export const PAGES_TO_LINK = [
  "/", "/admin/audit", "/admin/cohorts", "/admin/cohorts/[slug]", "/admin/homework", "/admin/homework/[id]", "/admin/invitations", "/admin/invitations/sent", "/admin/people",
  "/admin/tokens", "/admin/tokens/backends", "/admin/tokens/keys", "/admin/tokens/limits", "/admin/tracks/[track]", "/class-docs", "/class-docs/[page]", "/class-docs/show", "/directory", "/docs", "/docs/[slug]", "/fellows",
  "/homework", "/homework/review", "/homework/share", "/homework/week/[week]/[slug]", "/me", "/me/advancement", "/me/ai", "/me/authenticator", "/me/badges", "/me/homework", "/me/team", "/me/team/backlog", "/me/team/backlog/new", "/me/team/finish", "/me/team/others", "/me/team/people", "/me/team/timeline", "/me/team/planning", "/me/team/planning/work", "/me/team/planning/roles", "/me/team/planning/start", "/me/team/roles", "/me/team/standup", "/me/teams", "/me/teams/timeline", "/me/profile",
  "/partner", "/partner/changes", "/partner/fellows", "/partner/history", "/partner/models", "/partner/months", "/partner/teams", "/teaching/attendance", "/teaching/attendance/[id]", "/teaching/attendance/made-up", "/teaching/projects", "/teaching/projects/picks/[id]", "/teaching/team-notes", "/teaching/team-notes/[team]", "/teaching/teams",
] as const;

/** What can be in the place of [id], [slug]… Never something that looks like a key or a token. */
const PART: Record<string, (part: string) => boolean> = {
  "[id]": (part) => ROW_ID.test(part),
  "[team]": (part) => ROW_ID.test(part),
  "[week]": (part) => /^\d{1,2}$/.test(part),
  "[slug]": (part) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(part) && part.length <= 60 && looksLike(part) === "other text",
  "[page]": (part) => CLASS_PAGES.some(({ slug }) => slug === part),
  "[track]": (part) => /^[a-z]+(-[a-z]+)*$/.test(part) && part.length <= 30,
};

const fits = (page: string, path: string) => {
  const [names, parts] = [page.split("/"), path.split("/")];
  return names.length === parts.length && names.every((name, at) => PART[name]?.(parts[at]!) ?? name === parts[at]);
};

/** The whole address of a page of ours, or null for anything else. Nothing goes after it: no ?, and no #. */
export function pageLink(path: unknown, origin: string): string | null {
  if (typeof path !== "string" || !PAGES_TO_LINK.some((page) => fits(page, path))) return null;
  const url = new URL(path, origin);
  return url.origin === new URL(origin).origin && url.pathname === path ? url.href : null;
}
