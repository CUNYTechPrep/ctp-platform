// What the first page of someone's dashboard says for their roles: what they should know first, and what waits for them. Which pages
// they have is in the menu (lib/nav/menu.ts). What an instructor or a TA has waiting comes from their sections.

import type { ClassNeeds } from "../attendance/service";
import type { OpenClaim } from "../homework/own-claims";
import { fellowPlace, newestPlaces, type HomeworkViewer } from "../homework/access";
import type { Role } from "../roles";

export type PageLink = { href: string; text: string; /** A line under it. */ about?: string };
export type FlaggedSection = { slug: string; name: string; count: number };
export type OwnPages = { /** What they should know first, like that they aren't in a section. */ notes: string[]; /** With a count. */ waiting: PageLink[] };

const ATTENDANCE = "/teaching/attendance";

export const NO_SECTION = "You're not in a section right now. Its homework and fellows are here once you are.";
export const NOT_YET = "You're not in a section yet. Your homework is here once you are.";
export const DROPPED = "You're not in a cohort right now. What you turned in stays under Homework, and you can still read it.";

/** The one class that a line is about. */
const classHref = (id: string) => `${ATTENDANCE}/${encodeURIComponent(id)}`;
const className = ({ week, section }: ClassNeeds) => `Week ${week}'s class${section ? ` of ${section}` : ""}`;
/** More lines than this about one kind of thing are one line, to the list of classes. */
const MOST = 3;

/** `flagged` has the sections with answers to share in class, for whoever teaches them. */
export function ownPages(roles: readonly Role[], viewer: HomeworkViewer, flagged: readonly FlaggedSection[] = [], /** The classes that fellows asked to be excused from. */ asked: readonly ClassNeeds[] = [], /** The marked classes that nobody confirmed. */ unconfirmed: readonly ClassNeeds[] = [], /** A fellow's own claims that got "not yet". */ claims: readonly OpenClaim[] = [], /** The sections with claims that got "not yet" and came again, for whoever answers there. */ again: readonly FlaggedSection[] = []): OwnPages {
  const places = viewer.places.length > 0 ? newestPlaces(viewer) : [];
  const teaches = roles.includes("INSTRUCTOR") && places.some(({ role }) => role === "INSTRUCTOR");
  const assists = roles.includes("TA") ? places.filter(({ role }) => role === "TA") : [];
  const looksAfter = teaches || assists.length > 0;
  const notes: string[] = [];
  if (assists.length > 0) notes.push(`You're a TA for ${assists.map(({ sectionName }) => sectionName).join(" and ")}. You can read the work of the other sections too.`);
  if (!looksAfter && (roles.includes("INSTRUCTOR") || roles.includes("TA"))) notes.push(NO_SECTION);
  if (roles.includes("FELLOW") && viewer.droppedOut) notes.push(DROPPED);
  else if (roles.includes("FELLOW") && fellowPlace(viewer) === null) notes.push(NOT_YET);
  const waiting: PageLink[] = looksAfter
    ? [
        ...(unconfirmed.length > MOST ? [{ href: ATTENDANCE, text: `${unconfirmed.length} classes aren't confirmed` }] : unconfirmed.map((one) => ({ href: classHref(one.id), text: `${className(one)} isn't confirmed` }))),
        ...(asked.length > MOST ? [{ href: ATTENDANCE, text: `${asked.reduce((sum, { count }) => sum + count, 0)} asked to be excused from class` }] : asked.map((one) => ({ href: classHref(one.id), text: `${one.count} asked to be excused from ${className(one)}` }))),
        ...again.map(({ slug, name, count }) => ({ href: `/homework/review?section=${encodeURIComponent(slug)}&week=all`, text: `${count === 1 ? "1 claim" : `${count} claims`} sent again, ${name}`, about: "They got “Not yet” and changed since. Look for “Changed, look again”." })),
        ...flagged.map(({ slug, name, count }) => ({ href: `/homework/share?section=${encodeURIComponent(slug)}`, text: `${count} flagged to share, ${name}` })),
      ]
    : [];
  if (claims.length > MOST) waiting.push({ href: "/me/advancement#self-advocacy", text: `${claims.length} of your claims got “Not yet”`, about: "Read the notes, change the claims and send them again. They have no due date." });
  else waiting.push(...claims.map(({ name, week, slug }) => ({ href: `/homework/week/${week}/${slug}`, text: `Your ${name} claim from Week ${week} got “Not yet”`, about: "Read the note, change the claim and send it again. It has no due date." })));
  return { notes, waiting };
}
