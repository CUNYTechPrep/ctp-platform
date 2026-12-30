// What the first page of someone's dashboard says for their roles: what they should know first, and what waits for them. Which pages
// they have is in the menu (lib/nav/menu.ts). What an instructor or a TA has waiting comes from their sections.

import { fellowPlace, newestPlaces, type HomeworkViewer } from "../homework/access";
import type { Role } from "../roles";

export type PageLink = { href: string; text: string };
export type FlaggedSection = { slug: string; name: string; count: number };
export type OwnPages = { /** What they should know first, like that they aren't in a section. */ notes: string[]; /** With a count. */ waiting: PageLink[] };

const ATTENDANCE = "/teaching/attendance";

export const NO_SECTION = "You're not in a section right now. Its homework and fellows are here once you are.";
export const NOT_YET = "You're not in a section yet. Your homework is here once you are.";
export const DROPPED = "You're not in a cohort right now. What you turned in stays under Homework, and you can still read it.";

/** `flagged` has the sections with answers to share in class, for whoever teaches them. */
export function ownPages(roles: readonly Role[], viewer: HomeworkViewer, flagged: readonly FlaggedSection[] = [], /** How many asked to be excused from a class. */ asked = 0, /** The weeks of marked classes that nobody confirmed. */ unconfirmed: readonly number[] = []): OwnPages {
  const places = viewer.places.length > 0 ? newestPlaces(viewer) : [];
  const teaches = roles.includes("INSTRUCTOR") && places.some(({ role }) => role === "INSTRUCTOR");
  const assists = roles.includes("TA") ? places.filter(({ role }) => role === "TA") : [];
  const looksAfter = teaches || assists.length > 0;
  const notes: string[] = [];
  if (assists.length > 0) notes.push(`You're a TA for ${assists.map(({ sectionName }) => sectionName).join(" and ")}. You can read the work of the other sections too.`);
  if (!looksAfter && (roles.includes("INSTRUCTOR") || roles.includes("TA"))) notes.push(NO_SECTION);
  if (roles.includes("FELLOW") && viewer.droppedOut) notes.push(DROPPED);
  else if (roles.includes("FELLOW") && fellowPlace(viewer) === null) notes.push(NOT_YET);
  const waiting = looksAfter
    ? [
        ...(unconfirmed.length > 0 ? [{ href: ATTENDANCE, text: unconfirmed.length === 1 ? `Week ${unconfirmed[0]}'s class isn't confirmed` : `${unconfirmed.length} classes aren't confirmed` }] : []),
        ...(asked > 0 ? [{ href: ATTENDANCE, text: `${asked} asked to be excused from class` }] : []),
        ...flagged.map(({ slug, name, count }) => ({ href: `/homework/share?section=${encodeURIComponent(slug)}`, text: `${count} flagged to share, ${name}` })),
      ]
    : [];
  return { notes, waiting };
}
