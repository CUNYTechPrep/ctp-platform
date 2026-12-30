// What the first page of someone's dashboard has for their roles: what waits for them, and the pages that role is for. What an
// instructor or a TA can open comes from their sections. A team can add a link to a role here. What's in the header isn't repeated.

import { fellowPlace, newestPlaces, type HomeworkViewer } from "../homework/access";
import { INVITE_PERMISSIONS } from "../admin/scope";
import { can, isOnStaff, type Permission, type Who } from "../permissions";
import type { Role } from "../roles";

export type PageLink = { href: string; text: string };
export type FlaggedSection = { slug: string; name: string; count: number };
export type OwnPages = { /** What they should know first, like that they aren't in a section. */ notes: string[]; /** With a count. */ waiting: PageLink[]; links: PageLink[] };

const PLATFORM = { href: "/platform", text: "Platform dashboard" };
const REVIEW = { href: "/homework/review", text: "Who turned in what" };
const TEAM_NOTES = { href: "/teaching/team-notes", text: "Team notes" };
const ATTENDANCE = { href: "/teaching/attendance", text: "Attendance" };
const PROJECTS = { href: "/teaching/projects", text: "Project pitches" };

export const NO_SECTION = "You're not in a section right now. Its homework and fellows are here once you are.";
export const NOT_YET = "You're not in a section yet. Your homework is here once you are.";
export const DROPPED = "You're not in a cohort right now. What you turned in stays under Homework, and you can still read it.";

const LINKS: Partial<Record<Role, PageLink[]>> = {
  EPL_PARTNER: [
    { href: "/partner/teams", text: "Your teams" },
    { href: "/partner", text: "Your AI account" },
  ],
};

/** For staff, and each one only for whoever may open it. The pages ask for the same. */
const STAFF_LINKS: readonly (PageLink & { needs: readonly Permission[] })[] = [
  { href: "/admin/people", text: "People", needs: ["people.view"] },
  { href: "/admin/invitations", text: "Invitations", needs: INVITE_PERMISSIONS },
  { href: "/admin/tokens", text: "AI", needs: ["tokens.view"] },
  { href: "/admin", text: "All of admin", needs: ["admin.open"] },
];

/** `flagged` has the sections with answers to share in class, for whoever teaches them. `manages` is for an instructor of the semester that's running. */
export function ownPages(who: Who, viewer: HomeworkViewer, flagged: readonly FlaggedSection[] = [], manages = false, /** How many asked to be excused from a class. */ asked = 0, /** The weeks of marked classes that nobody confirmed. */ unconfirmed: readonly number[] = []): OwnPages {
  const { roles } = who;
  const places = viewer.places.length > 0 ? newestPlaces(viewer) : [];
  const teaches = roles.includes("INSTRUCTOR") && places.some(({ role }) => role === "INSTRUCTOR");
  const assists = roles.includes("TA") ? places.filter(({ role }) => role === "TA") : [];
  const looksAfter = teaches || assists.length > 0;
  const notes: string[] = [];
  const links: PageLink[] = [];
  if (looksAfter) links.push(REVIEW, ATTENDANCE, PROJECTS, TEAM_NOTES);
  if (teaches) links.push({ href: "/admin/homework", text: "Publish homework" }, ...(manages ? [{ href: "/teaching/badges", text: "Badges" }, { href: "/teaching/teams", text: "Teams" }] : []));
  if (assists.length > 0) notes.push(`You're a TA for ${assists.map(({ sectionName }) => sectionName).join(" and ")}. You can read the work of the other sections too.`);
  if (!looksAfter && (roles.includes("INSTRUCTOR") || roles.includes("TA"))) notes.push(NO_SECTION);
  if (roles.includes("FELLOW") && viewer.droppedOut) notes.push(DROPPED);
  else if (roles.includes("FELLOW")) {
    if (fellowPlace(viewer) === null) notes.push(NOT_YET);
    links.push(PLATFORM);
  }
  if (isOnStaff(who)) links.push(...STAFF_LINKS.filter(({ needs }) => needs.some((one) => can(who, one))).map(({ href, text }) => ({ href, text })));
  for (const role of roles) links.push(...(LINKS[role] ?? []));
  if (looksAfter && !links.includes(PLATFORM)) links.push(PLATFORM);
  const waiting = looksAfter
    ? [
        ...(unconfirmed.length > 0 ? [{ href: ATTENDANCE.href, text: unconfirmed.length === 1 ? `Week ${unconfirmed[0]}'s class isn't confirmed` : `${unconfirmed.length} classes aren't confirmed` }] : []),
        ...(asked > 0 ? [{ href: ATTENDANCE.href, text: `${asked} asked to be excused from class` }] : []),
        ...flagged.map(({ slug, name, count }) => ({ href: `/homework/share?section=${encodeURIComponent(slug)}`, text: `${count} flagged to share, ${name}` })),
      ]
    : [];
  return { notes, waiting, links };
}
