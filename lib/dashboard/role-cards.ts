// The cards on someone's dashboard: one for each role they have, with the pages that role
// is for. What an instructor or a TA can open comes from their sections. A team can add a link to a role here.

import { newestPlaces, type HomeworkViewer } from "../homework/access";
import { ROLE_LABELS, type Role } from "../roles";

export type CardLink = { href: string; text: string };
export type FlaggedSection = { slug: string; name: string; count: number };
export type RoleCard = { key: string; title: string; about: string; links: CardLink[] };

const DIRECTORY = { href: "/directory", text: "Directory" };
const PLATFORM = { href: "/platform", text: "Platform dashboard" };
const HELP = { href: "/docs", text: "Help pages" };

const NO_SECTION = "You're not in a section right now. Its homework and fellows are here once you are.";

const CARDS: Record<Role, Omit<RoleCard, "key" | "title">> = {
  FELLOW: { about: "Every week's homework, and how things work.", links: [{ href: "/homework", text: "Homework" }, PLATFORM, HELP] },
  STAFF: {
    about: "Look after accounts, invitations and AI use.",
    links: [
      { href: "/admin/people", text: "People" },
      { href: "/admin/invitations", text: "Invitations" },
      { href: "/admin/tokens", text: "AI" },
      { href: "/admin", text: "All of admin" },
    ],
  },
  MENTOR: { about: "Find fellows, and the others in CTP.", links: [DIRECTORY, HELP] },
  ALUMNI: { about: "Find people from your cohort, and the others in CTP.", links: [DIRECTORY, HELP] },
  EPL_PARTNER: { about: "The teams you follow, the AI account you own, and the people in CTP.", links: [{ href: "/partner/teams", text: "Your teams" }, { href: "/partner", text: "Your AI account" }, DIRECTORY, HELP] },
  // Until they're in a section.
  INSTRUCTOR: { about: NO_SECTION, links: [HELP] },
  TA: { about: NO_SECTION, links: [HELP] },
};

/** For a fellow who was dropped. */
const DROPPED: Omit<RoleCard, "key" | "title"> = { about: "You're not in a cohort right now. What you turned in stays here, and you can still read it.", links: [HELP] };

/** `flagged` has the sections with answers to share in class, for whoever teaches them. `manages` is for an instructor of the semester that's running. */
export function roleCards(roles: readonly Role[], viewer: HomeworkViewer, flagged: readonly FlaggedSection[] = [], manages = false, /** How many asked to be excused from a class. */ asked = 0, /** The weeks of marked classes that nobody confirmed. */ unconfirmed: readonly number[] = []): RoleCard[] {
  const places = viewer.places.length > 0 ? newestPlaces(viewer) : [];
  const teaches = places.some(({ role }) => role === "INSTRUCTOR");
  const assists = places.filter(({ role }) => role === "TA");
  const toShare = flagged.map(({ slug, name, count }) => ({ href: `/homework/share?section=${encodeURIComponent(slug)}`, text: `Flagged to share, ${name} (${count})` }));
  const review = { href: "/homework/review", text: "Who turned in what" };
  const waits = [unconfirmed.length === 1 ? `Week ${unconfirmed[0]} isn't confirmed` : unconfirmed.length > 1 && `${unconfirmed.length} classes aren't confirmed`, asked > 0 && `${asked} asked to be excused`].filter(Boolean);
  const attendance = { href: "/teaching/attendance", text: waits.length > 0 ? `Attendance (${waits.join(", ")})` : "Attendance" };
  const projects = { href: "/teaching/projects", text: "Project pitches" };
  const cardOf = (role: Role): Omit<RoleCard, "key" | "title"> => {
    if (role === "FELLOW" && viewer.droppedOut) return DROPPED;
    if (role === "INSTRUCTOR" && teaches) return { about: "Every section of your track.", links: [review, attendance, projects, ...toShare, { href: "/admin/homework", text: "Publish homework" }, ...(manages ? [{ href: "/teaching/badges", text: "Badges" }, { href: "/teaching/teams", text: "Teams" }] : []), PLATFORM] };
    if (role === "TA" && assists.length > 0) return { about: `The fellows in ${assists.map(({ sectionName }) => sectionName).join(" and ")}. You can read the work of the other sections too.`, links: [review, ...(teaches ? [] : [attendance, projects, ...toShare, PLATFORM])] };
    return CARDS[role];
  };
  return roles.map((role) => ({ key: role, title: ROLE_LABELS[role], ...cardOf(role) }));
}
