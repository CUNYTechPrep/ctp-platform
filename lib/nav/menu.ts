// The one menu of the platform, on the left of nearly every page: which pages someone has, each of them once. It asks what the pages
// ask, and each page still checks that itself. lib/nav/every-page-db.test.ts opens every entry for every role.
// A new page that isn't part of one of these goes in here.

import { canAny, COHORT_PEOPLE, TRACK_FELLOWS } from "../admin/scope";
import { CLASS_DOCS, CLASS_DOCS_START, SYLLABUS } from "../class-docs/parts";
import { hasPage, type DashboardPages } from "../dashboard/pages";
import { canPublish, fellowPlace, hasHomework, newestPlaces, type HomeworkViewer } from "../homework/access";
import { can, type Who } from "../permissions";
import type { Role } from "../roles";
import { aiPagesFor } from "./ai-pages";
import type { NavLink, SiteMenu } from "./links";

export type MenuFacts = {
  who: Who & { dropped: boolean; ownsBackend: boolean };
  viewer: HomeworkViewer;
  /** The pages of their own dashboard (lib/dashboard/pages.ts). */
  own: DashboardPages;
  /** They may see who does what on some teams. */
  work: boolean;
  /** They take notes on some teams. */
  notes: boolean;
  /** An instructor of a semester that's running. */
  teaches: boolean;
  /** A TA or an instructor of a semester that isn't over. */
  looksAfter: boolean;
  /** They get a link to the syllabus, and to the class docs (linksToDocs). */
  syllabus: boolean;
  docs: boolean;
  /** They're on a team, or were. */
  teams: boolean;
};

/** They have nothing of their own here yet, so the directory is what they come for. */
const LOOKS_AROUND: readonly Role[] = ["MENTOR", "ALUMNI"];

export function menuFor({ who, viewer, own, work, notes, teaches, looksAfter, syllabus, docs, teams: onTeams }: MenuFacts): SiteMenu {
  const { roles } = who;
  const fellow = fellowPlace(viewer) !== null;
  const reviews = !fellow && viewer.places.length > 0 && newestPlaces(viewer).some(({ role }) => role !== "FELLOW");
  // A fellow who's also a TA somewhere has their own homework first, and marks classes too.
  const marks = viewer.places.length > 0 && newestPlaces(viewer).some(({ role }) => role !== "FELLOW");
  const homework = hasHomework(roles, viewer);
  const partner = roles.includes("EPL_PARTNER");
  const publishes = viewer.places.some((place) => place.cohortId === viewer.places[0]!.cohortId && canPublish(viewer, place));
  const ai = aiPagesFor(who);
  const staffFellows = canAny(who, TRACK_FELLOWS);

  const teams: NavLink[] = [
    ...(work || notes ? [{ url: "/me/teams/work", title: "This week" }] : []),
    ...(marks ? [{ url: "/teaching/projects", title: "Pitches" }] : []),
    ...(teaches ? [{ url: "/teaching/live-coding", title: "Live coding" }, { url: "/teaching/teams", title: "Placing" }] : []),
  ];
  const platform = { url: "/platform", title: "Platform" };
  const main: (NavLink | false | undefined)[] = [
    (roles.some((role) => !LOOKS_AROUND.includes(role)) || onTeams || own.some(({ url }) => url !== "/me" && url !== "/me/advancement")) && { url: "/me", title: "Dashboard" },
    homework ? { url: reviews ? "/homework/review" : "/homework", title: "Homework", also: ["/homework"] } : hasPage(own, "/me/homework") && { url: "/me/homework", title: "Homework" },
    marks && { url: "/teaching/attendance", title: "Attendance" },
    publishes && { url: "/admin/homework", title: "Publish homework" },
    can(who, "people.view") && { url: "/admin/people", title: "People", also: ["/admin/invitations", "/admin/tracks"] },
    // Their own team first. Without one that plans here, it opens on the others.
    hasPage(own, "/me/sprint") ? { url: "/me/sprint", title: "Sprint" } : hasPage(own, "/me/sprint/teams") && { url: "/me/sprint/teams", title: "Sprint" },
    hasPage(own, "/me/team") && { url: "/me/team", title: "Your team" },
    hasPage(own, "/me/advancement") && { url: "/me/advancement", title: "Advancement" },
    (staffFellows || teaches) && { url: "/fellows", title: "Fellows" },
    teams[0] && { url: teams[0].url, title: "Teams", also: teams.slice(1).map(({ url }) => url) },
    canAny(who, COHORT_PEOPLE) && { url: "/admin/cohorts", title: "Cohorts" },
    ai[0] && { url: ai[0].url, title: "AI", also: ["/admin/tokens"] },
    can(who, "platform.view") && platform,
    can(who, "audit.view") && { url: "/admin/audit", title: "Audit log" },
    partner && { url: "/partner/models", title: "Your models" },
    partner && { url: "/partner/history", title: "History" },
    syllabus && { url: SYLLABUS, title: "Syllabus" },
    docs && { url: CLASS_DOCS_START, title: "Class docs", also: [CLASS_DOCS] },
  ];
  const more: (NavLink | false | undefined)[] = [
    hasPage(own, "/me/teams") && { url: "/me/teams", title: "Sprint recap" },
    hasPage(own, "/me/ai") && { url: "/me/ai", title: "Your AI", also: ["/me/keys"] },
    !who.dropped && { url: "/directory", title: "Directory" },
    !can(who, "platform.view") && (can(who, "flags.manage") || (roles.includes("FELLOW") && !viewer.droppedOut) || looksAfter) && platform,
  ];
  const there = (links: (NavLink | false | undefined)[]) => links.filter((link): link is NavLink => Boolean(link));
  return { main: there(main), more: there(more), teams };
}
