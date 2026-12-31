// The class that's about to start, is on now or was today, with what whoever teaches it does then. It's on top of their dashboard.
// Each thing is a link to the page that does it, and that page checks again. Server only.

import { EARLY, OVER } from "../attendance/marks";
import type { Db } from "../auth/store";
import { docsPlaces } from "../class-docs/access";
import { fileOf } from "../class-docs/files";
import { SHOW, SYLLABUS } from "../class-docs/parts";
import { partsFor } from "../class-docs/syllabus-file";
import { canPublish, reviewSections, type HomeworkViewer } from "../homework/access";
import { loadQuizSections } from "../homework/quiz";
import type { Who } from "../permissions";

/** How long after a class it's still on the dashboard. */
const STAYS = 24 * 60 * 60 * 1000;

export type ClassDayLink = { href: string; text: string };
export type ClassDay = { id: string; week: number; section: string; startsAt: Date; /** Class is over by then. */ over: boolean; confirmed: boolean; /** What to do first is first. */ links: ClassDayLink[]; /** What the class is made of, in order. Empty after class, and when the syllabus doesn't say. */ parts: string[]; /** For an instructor, when the syllabus doesn't have the parts: its page that says what to do. */ noParts: string | null };

/** The classes of the sections someone looks after, from an hour before one starts until a day after. Empty for everyone else. */
export async function loadClassDay(db: Db, viewer: HomeworkViewer, who: Who, now: Date, syllabusOf = fileOf): Promise<ClassDay[]> {
  const sections = (await reviewSections(db, viewer)).filter(({ mayAnswer }) => mayAnswer);
  if (sections.length === 0) return [];
  const at = now.getTime();
  const classes = await db.classSession.findMany({ where: { sectionId: { in: sections.map(({ id }) => id) }, startsAt: { gt: new Date(at - STAYS), lte: new Date(at + EARLY) } }, orderBy: [{ startsAt: "asc" }, { id: "asc" }], select: { id: true, week: true, startsAt: true, confirmedAt: true, sectionId: true } });
  if (classes.length === 0) return [];
  const [docs, quizzes, teams] = await Promise.all([docsPlaces(db, viewer, who, now), loadQuizzes(db, viewer, sections, classes.map(({ week }) => week), now), db.team.findMany({ where: { OR: sections.map(({ semesterId, track }) => ({ semesterId, track })) }, select: { semesterId: true, track: true, sectionId: true } })]);
  return classes.map(({ id, week, startsAt, confirmedAt, sectionId }) => {
    const section = sections.find((one) => one.id === sectionId)!;
    const over = startsAt.getTime() + OVER <= at;
    const confirmed = confirmedAt !== null;
    const file = syllabusOf(section.track);
    const place = file && docs.find((one) => one.sectionId === sectionId && one.mayShow);
    const text = file?.weeks.find((one) => one.week === week);
    const written = place && !over && text ? partsFor(text, section.name) : [];
    // Like the page for class, never from a draft.
    const parts = text?.draft ? [] : written;
    const inDocs = place && new URLSearchParams({ semester: place.semesterSlug, section: place.sectionSlug, week: String(week) });
    const attendance = { href: `/teaching/attendance/${id}`, text: over ? "Confirm attendance" : confirmed ? "Attendance" : "Mark attendance" };
    const hasTeams = teams.some((team) => team.semesterId === section.semesterId && team.track === section.track && (team.sectionId === null || team.sectionId === sectionId));
    const links = over
      ? [...(confirmed ? [] : [attendance]), ...(hasTeams ? [{ href: `/me/teams/work?${new URLSearchParams({ section: sectionId, week: String(week), notes: "open" })}`, text: "Write team notes" }] : [])]
      : [attendance, ...(place ? [{ href: `${SHOW}?${inDocs}`, text: "Show the syllabus" }] : []), ...quizzes.filter((quiz) => quiz.sectionId === sectionId && quiz.week === week).map(({ href, text }) => ({ href, text }))];
    return { id, week, section: section.name, startsAt, over, confirmed, links, parts, noParts: place && place.seesDrafts && !over && written.length === 0 ? `${SYLLABUS}?${inDocs}#open-week` : null };
  }).filter(({ links }) => links.length > 0);
}

/** The quizzes of these weeks that aren't over, for an instructor. A TA can't open one. */
async function loadQuizzes(db: Db, viewer: HomeworkViewer, sections: Awaited<ReturnType<typeof reviewSections>>, weeks: number[], now: Date) {
  const teaches = sections.filter((section) => canPublish(viewer, section));
  if (teaches.length === 0) return [];
  const items = await db.homeworkItem.findMany({
    where: { quiz: true, week: { in: weeks }, OR: teaches.map(({ semesterId, track }) => ({ semesterId, track })) },
    orderBy: { position: "asc" },
    select: { id: true, week: true, versions: { orderBy: { number: "desc" }, take: 1, select: { id: true, title: true } } },
  });
  const found = await Promise.all(items.map(async ({ id, week, versions: [version] }) => (version ? (await loadQuizSections(db, id, now)).filter(({ state }) => state !== "closed").map((section) => ({ sectionId: section.id, week, href: `/admin/homework/${version.id}`, text: `${section.state === "open" ? "Close" : "Open"} the quiz${items.length > 1 ? `, ${version.title}` : ""}` })) : [])));
  return found.flat();
}
