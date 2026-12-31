// The teams of a section in one week, for whoever looks after them: who's doing what, and the notes about each team. The two parts keep
// their own checks, so one can be there without the other. Server only.

import type { Db } from "../auth/store";
import { loadTeamWork, workPlaces, type TeamWork } from "../team-badges/work";
import { sharedWith } from "../teams/shared-projects";
import { loadPlaceTimeline } from "../team-plan/load-timeline";
import { between } from "../team-plan/clashes";
import type { Line, Timeline } from "../team-plan/timeline";
import { loadNotesPage, type NotesPage, type Reader } from "./service";

/** The boards where someone sees who does what. */
export const readerPlaces = async (db: Db, { viewer, who }: Reader, now: Date) => (who ? workPlaces(db, viewer, who, now) : []);

/** Teams of the section that build one app with others. `elsewhere` has the names of the ones in another section. */
export type SectionApp = { name: string; about: string; teams: string[]; elsewhere: string[]; /** What's blocked between its teams now. Null without a timeline. */ blocked: Line[] | null };
export type TeamsWeek = { notes: NotesPage; /** Null on a track without sprints here. */ work: TeamWork | null; /** What the section's teams plan. Null like the work. */ timeline: Timeline | null; /** From A to Z. */ apps: SectionApp[]; /** By its id, the names of the teams that a team helps. */ helps: Record<string, string[]> };

async function linksOf(db: Db, ids: readonly string[], timeline: Timeline | null): Promise<Pick<TeamsWeek, "apps" | "helps">> {
  const helps: TeamsWeek["helps"] = {};
  const apps = new Map<string, SectionApp>();
  for (const [id, { app, help }] of await sharedWith(db, ids)) {
    // Two teams can help each other in more than one group.
    if (help.length > 0) helps[id] = [...new Map(help.flatMap(({ others }) => others.map((one) => [one.id, one.name] as const))).values()].sort((a, b) => a.localeCompare(b));
    // One semester has each name once, whatever its capitals are.
    if (app && !apps.has(app.name)) apps.set(app.name, { name: app.name, about: app.about, teams: [id, ...app.others.map((one) => one.id).filter((one) => ids.includes(one))], elsewhere: app.others.filter((one) => !ids.includes(one.id)).map(({ name }) => name), blocked: timeline && between(timeline.waits, [id, ...app.others.map((one) => one.id)]) });
  }
  return { apps: [...apps.values()].sort((a, b) => a.name.localeCompare(b.name)), helps };
}

/** Null for a section that isn't theirs to look after. */
export async function loadTeamsWeek(db: Db, reader: Reader, asked: { section: string | null; week: number | null }, now: Date): Promise<TeamsWeek | null> {
  // A week starts right after a class, and its notes an hour before the next one. So the notes are of the newest class until that week.
  const [notes, places] = await Promise.all([loadNotesPage(db, reader, asked, now), readerPlaces(db, reader, now)]);
  if (!notes) return null;
  const { section } = notes;
  const place = section && places.find(({ semesterId, track }) => semesterId === section.semesterId && track === section.track);
  const [work, plans] = place && section ? await Promise.all([loadTeamWork(db, place, { viewer: reader.viewer, section: section.id, week: asked.week, now }), loadPlaceTimeline(db, place, section.id, now)]) : [null, null];
  const ids = [...new Set([...(work?.teams ?? []), ...notes.teams].map(({ id }) => id))];
  return { notes, work, timeline: plans?.timeline ?? null, ...(ids.length === 0 ? { apps: [], helps: {} } : await linksOf(db, ids, plans?.timeline ?? null)) };
}
