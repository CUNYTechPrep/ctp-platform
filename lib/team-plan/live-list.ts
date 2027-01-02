// What the teams of an instructor's classes gave them to code live: one list for each class (docs/brainstorm.md). Only from what GitHub says, for public
// repos with CTP's app, and never of a team with an EPL partner. Whoever calls it has checked what this person teaches. Server only.

import type { Db } from "../auth/store";
import type { TrackName } from "../permissions";
import { SEMESTER_NAME, semesterName } from "../semesters";
import { classesOf } from "../team-badges/classes";
import { countsFrom, loadRepoWork } from "../team-badges/milestones";

export type LiveIssue = { number: number; title: string; url: string; team: string; /** The class it's for. Null when its week has none. */ due: Date | null; week: number; is: "next" | "later" | "not done" | "done" };
export type LiveClass = { id: string; name: string; /** "C12, Spring" */ semester: string; issues: LiveIssue[] };

const ORDER = { next: 0, later: 1, "not done": 2, done: 3 } as const;

export async function loadLiveLists(db: Db, teaches: readonly { semesterId: string; track: TrackName }[], now: Date): Promise<LiveClass[]> {
  if (teaches.length === 0) return [];
  const sections = await db.section.findMany({ where: { OR: teaches.map(({ semesterId, track }) => ({ semesterId, track })) }, orderBy: [{ semester: { startsOn: "desc" } }, { slug: "asc" }], select: { id: true, name: true, track: true, semesterId: true, semester: { select: { startsOn: true, ...SEMESTER_NAME } } } });
  const teams = await db.team.findMany({ where: { sectionId: { in: sections.map(({ id }) => id) }, plansHere: true, noProject: false }, orderBy: { name: "asc" }, select: { id: true, name: true, sectionId: true, repoUrl: true, repoLabels: true } });
  return Promise.all(
    sections.map(async ({ id, name, track, semesterId, semester }) => {
      const its = teams.filter(({ sectionId }) => sectionId === id);
      const classes = await classesOf(db, { semesterId, track }, id);
      const work = await loadRepoWork(db, its, countsFrom(semester, classes));
      const next = classes.find(({ startsAt }) => startsAt > now)?.week ?? null;
      const issues: LiveIssue[] = its.flatMap((team) => {
        const repo = work.get(team.id);
        if (!repo || repo.isPrivate) return [];
        return [...repo.features, ...repo.others].flatMap(({ number, title, url, week, done, live }): LiveIssue[] => {
          // Without a week nobody gave it for a class.
          if (!live || week === null) return [];
          const due = classes.find((one) => one.week === week)?.startsAt ?? null;
          return [{ number, title, url, team: team.name, due, week, is: done ? "done" : due !== null && due <= now ? "not done" : week === next ? "next" : "later" }];
        });
      });
      return { id, name, semester: semesterName(semester), issues: issues.sort((a, b) => ORDER[a.is] - ORDER[b.is] || a.week - b.week || a.team.localeCompare(b.team) || a.number - b.number) };
    }),
  );
}
