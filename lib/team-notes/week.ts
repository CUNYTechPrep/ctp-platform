// The teams of a section in one week, for whoever looks after them: who's doing what, and the notes about each team. The two parts keep
// their own checks, so one can be there without the other. Server only.

import type { Db } from "../auth/store";
import { loadTeamWork, workPlaces, type TeamWork } from "../team-badges/work";
import { loadNotesPage, type NotesPage, type Reader } from "./service";

/** The boards where someone sees who does what. */
export const readerPlaces = async (db: Db, { viewer, who }: Reader, now: Date) => (who ? workPlaces(db, viewer, who, now) : []);

export type TeamsWeek = { notes: NotesPage; /** Null on a track without sprints here. */ work: TeamWork | null };

/** Null for a section that isn't theirs to look after. */
export async function loadTeamsWeek(db: Db, reader: Reader, asked: { section: string | null; week: number | null }, now: Date): Promise<TeamsWeek | null> {
  // A week starts right after a class, and its notes an hour before the next one. So the notes are of the newest class until that week.
  const [notes, places] = await Promise.all([loadNotesPage(db, reader, asked, now), readerPlaces(db, reader, now)]);
  if (!notes) return null;
  const { section } = notes;
  const place = section && places.find(({ semesterId, track }) => semesterId === section.semesterId && track === section.track);
  return { notes, work: place && section ? await loadTeamWork(db, place, { viewer: reader.viewer, section: section.id, week: asked.week, now }) : null };
}
