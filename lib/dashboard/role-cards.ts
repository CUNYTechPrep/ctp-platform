// The cards on someone's dashboard: one for each role they have, with the pages that role
// is for. Being a TA or an instructor isn't an account role, so those come from their
// sections. A team can add a link to a role here.

import { newestPlaces, type HomeworkViewer } from "../homework/access";
import { ROLE_LABELS, type Role } from "../roles";

export type CardLink = { href: string; text: string };
export type FlaggedSection = { slug: string; name: string; count: number };
export type RoleCard = { key: string; title: string; about: string; links: CardLink[] };

const DIRECTORY = { href: "/directory", text: "Directory" };
const HELP = { href: "/docs", text: "Help pages" };

const CARDS: Record<Role, Omit<RoleCard, "key" | "title">> = {
  FELLOW: { about: "Every week's homework, and how things work.", links: [{ href: "/homework", text: "Homework" }, HELP] },
  STAFF: {
    about: "Look after accounts, invitations and AI use.",
    links: [
      { href: "/admin/people", text: "People" },
      { href: "/admin/invitations", text: "Invitations" },
      { href: "/admin/tokens", text: "Tokens" },
      { href: "/admin", text: "All of admin" },
    ],
  },
  MENTOR: { about: "Find fellows, and the others in CTP.", links: [DIRECTORY, HELP] },
  ALUMNI: { about: "Find people from your cohort, and the others in CTP.", links: [DIRECTORY, HELP] },
  EPL_PARTNER: { about: "The teams you follow, the Claude account you own, and the people in CTP.", links: [{ href: "/partner/teams", text: "Your teams" }, { href: "/partner", text: "Your Claude account" }, DIRECTORY, HELP] },
};

/** For a fellow who was dropped. */
const DROPPED: Omit<RoleCard, "key" | "title"> = { about: "You're not in a cohort right now. What you turned in stays here, and you can still read it.", links: [HELP] };

/** `flagged` has the sections with answers to share in class, for whoever teaches them. */
export function roleCards(roles: readonly Role[], viewer: HomeworkViewer, flagged: readonly FlaggedSection[] = []): RoleCard[] {
  const places = viewer.places.length > 0 ? newestPlaces(viewer) : [];
  const teaches = places.some(({ role }) => role === "INSTRUCTOR");
  const assists = places.filter(({ role }) => role === "TA");
  const toShare = flagged.map(({ slug, name, count }) => ({ href: `/homework/share?section=${encodeURIComponent(slug)}`, text: `Flagged to share, ${name} (${count})` }));
  const review = { href: "/homework/review", text: "Who turned in what" };
  return [
    ...roles.map((role) => ({ key: role, title: ROLE_LABELS[role], ...(role === "FELLOW" && viewer.droppedOut ? DROPPED : CARDS[role]) })),
    ...(teaches ? [{ key: "INSTRUCTOR", title: "Instructor", about: "Every section of your cohort.", links: [review, ...toShare, { href: "/admin/homework", text: "Publish homework" }] }] : []),
    ...(assists.length > 0 && !teaches ? [{ key: "TA", title: "TA", about: `The fellows in ${assists.map(({ sectionName }) => sectionName).join(" and ")}.`, links: [review, ...toShare] }] : []),
  ];
}
