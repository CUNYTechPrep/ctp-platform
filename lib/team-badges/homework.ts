// Who is done with a week's homework, and nothing more: not what's open, not that something was late, and not that someone
// was excused. Teammates read this, so nothing else may leave this file. Server only.

import type { Db } from "../auth/store";
import { stillHere } from "../cohorts/dropped";
import { progressOf } from "../homework/fellow";
import { isSettled } from "../homework/progress";
import { itemsOf, loadOut } from "../homework/out";
import { whatCounts } from "../homework/required";
import { datesIn, dueAt, dueOf } from "../homework/weeks";
import { onTeams } from "../homework/on-teams";
import type { TrackName } from "../permissions";

export type DoneWeek = { week: number; due: Date | null; done: boolean };

/** The weeks that have homework for each of these fellows of a track. Someone who isn't in a section, or was dropped, isn't in it. */
export async function doneWeeks(db: Db, { semesterId, track, userIds }: { semesterId: string; track: TrackName; userIds: readonly string[] }, now: Date): Promise<Map<string, DoneWeek[]>> {
  if (userIds.length === 0) return new Map();
  const [sections, teams] = await Promise.all([
    db.section.findMany({ where: { semesterId, track, members: { some: { role: "FELLOW", userId: { in: [...userIds] } } } }, select: { id: true, cohortId: true, classSessions: { select: { week: true, startsAt: true } } } }),
    onTeams(db, { semesterId, track }, userIds),
  ]);
  const found = await Promise.all(
    sections.map(async ({ id: sectionId, cohortId, classSessions }) => {
      const place = { semesterId, track, sectionId };
      const [out, members] = await Promise.all([loadOut(db, place, now), db.sectionMember.findMany({ where: { sectionId, role: "FELLOW", userId: { in: [...userIds] }, ...stillHere(cohortId) }, select: { userId: true } })]);
      const theirs = { userId: { in: members.map(({ userId }) => userId!) } };
      const [items, submissions, excuses] = await Promise.all([
        db.homeworkItem.findMany({ where: { ...itemsOf(place), id: { in: [...out.keys()] } }, orderBy: [{ week: "asc" }, { position: "asc" }], select: { id: true, week: true, quiz: true, ...datesIn(sectionId), interviewPrep: true, tour: true, opensAfterId: true } }),
        db.submission.findMany({ where: { itemId: { in: [...out.keys()] }, ...theirs }, select: { itemId: true, userId: true, status: true, submittedAt: true } }),
        db.excuseRequest.findMany({ where: { itemId: { in: [...out.keys()] }, ...theirs }, select: { itemId: true, userId: true, status: true } }),
      ]);
      const of = <T extends { itemId: string; userId: string }>(rows: T[]) => new Map(rows.map((row) => [`${row.userId} ${row.itemId}`, row]));
      const [work, asked] = [of(submissions), of(excuses)];
      return members.map(({ userId }) => {
        const isTheirs = (item: (typeof items)[number]) => {
          const { optional, due } = whatCounts({ ...item, due: dueOf(item, classSessions), classes: classSessions }, teams.get(userId!));
          // Whoever joined a team just now has longer for its tour, and the week doesn't wait for that.
          const week = dueAt(classSessions, item.week);
          return !optional && !(item.tour === "TEAM" && week !== null && (due === null || due > week));
        };
        const progress = (itemId: string, week: number) => progressOf({ submission: work.get(`${userId} ${itemId}`), excuse: asked.get(`${userId} ${itemId}`), due: dueAt(classSessions, week), now });
        const weeks = new Map<number, DoneWeek>();
        for (const item of items) {
          // What's optional gives the team nothing and takes nothing away.
          if (!isTheirs(item)) continue;
          const { id, week, opensAfterId } = item;
          // Part 2 of something they were excused from, or that was due before it was theirs to do, may never open for them.
          const first = opensAfterId === null ? undefined : items.find((item) => item.id === opensAfterId);
          const before = first && progress(first.id, first.week);
          if (before === "excused" || (before && !isTheirs(first!) && !isSettled(before))) continue;
          const day = weeks.get(week) ?? { week, due: dueAt(classSessions, week), done: true };
          weeks.set(week, { ...day, done: day.done && isSettled(progress(id, week)) });
        }
        return [userId!, [...weeks.values()]] as [string, DoneWeek[]];
      });
    }),
  );
  return new Map(found.flat());
}
