// The weekly entries of fellows, put together for whoever decides about their level: the staff of their track, and the
// instructors who teach it now. Everyone here is someone whose badges the reader may change (managesFellow), and only
// the semesters and tracks they manage count (managesTeams). Only what's turned in is read, never a draft.
// Who else may read homework is in lib/homework/access.ts.

import { managesFellow, managesTeams, type Manager } from "../admin/managers";
import { fellowPlaces } from "../admin/scope";
import type { Db } from "../auth/store";
import { stillHere } from "../cohorts/dropped";
import { goingOn } from "../going-on";
import { kudoSentence, namedKudos, toClaims, type Claims } from "../homework/entry";
import { progressOf } from "../homework/fellow";
import { itemsOf, loadOut } from "../homework/out";
import { dueAt } from "../homework/weeks";
import { TRACK_LABELS, type TrackName } from "../permissions";
import { runningTerm, SEMESTER_NAME, semesterName, semesterNow } from "../semesters";
import { names, plain, type EntryWeek } from "./standing";

const placesOf = (now: Date) => ({ ...fellowPlaces(now), select: { ...fellowPlaces(now).select, cohortId: true } });

export type SectionChoice = { id: string; name: string };
export type Standings = { sections: SectionChoice[]; /** By account. Someone who isn't in a section, or was dropped, isn't in it. */ of: Map<string, { section: SectionChoice; weeks: EntryWeek[]; last: number | null }> };

/** Where the fellows someone manages are with their entries this semester. */
export async function loadStandings(db: Db, manager: Manager, now: Date, only?: string): Promise<Standings> {
  const all = await db.section.findMany({
    where: { semester: semesterNow(now) },
    orderBy: [{ track: "asc" }, { slug: "asc" }],
    select: { id: true, name: true, track: true, cohortId: true, semesterId: true, semester: { select: { term: true } }, cohort: { select: { semesters: { select: { term: true, startsOn: true } } } }, classSessions: { select: { week: true, startsAt: true } } },
  });
  const sections = all.filter(({ semester, semesterId, track, cohort }) => {
    // Prisma reads these a moment after the section, so one that was just deleted is missing.
    if (!semester || !cohort) return false;
    const running = runningTerm(cohort.semesters, now);
    return (running === null || running === semester.term) && managesTeams(manager, { semesterId, track });
  });
  const found = await Promise.all(
    sections.map(async ({ id, name, semesterId, track, cohortId, classSessions }) => {
      const place = { semesterId, track, sectionId: id };
      const entries = { kind: "ENTRY" as const };
      const [out, members] = await Promise.all([
        loadOut(db, place, now, entries),
        db.sectionMember.findMany({ where: { sectionId: id, role: "FELLOW", userId: only ?? { not: null }, ...stillHere(cohortId) }, select: { userId: true, interviewPrep: true, user: { select: { status: true, cohortMemberships: placesOf(now) } } } }),
      ]);
      const mine = members.filter(({ user }) => user !== null && user.status !== "CLOSED" && managesFellow(manager, user.cohortMemberships, now));
      const [items, submissions, excuses] = await Promise.all([
        db.homeworkItem.findMany({ where: { ...itemsOf(place), id: { in: [...out.keys()] } }, orderBy: [{ week: "asc" }, { position: "asc" }], select: { id: true, week: true, interviewPrep: true } }),
        db.submission.findMany({ where: { itemId: { in: [...out.keys()] }, userId: { in: mine.map(({ userId }) => userId!) } }, select: { itemId: true, userId: true, status: true, submittedAt: true } }),
        db.excuseRequest.findMany({ where: { itemId: { in: [...out.keys()] }, userId: { in: mine.map(({ userId }) => userId!) } }, select: { itemId: true, userId: true, status: true } }),
      ]);
      const key = ({ itemId, userId }: { itemId: string; userId: string | null }) => `${userId} ${itemId}`;
      const [work, asked] = [new Map(submissions.map((row) => [key(row), row])), new Map(excuses.map((row) => [key(row), row]))];
      return mine.map(({ userId, interviewPrep }) => {
        const weeks = items
          .filter((item) => interviewPrep || !item.interviewPrep || work.get(key({ itemId: item.id, userId }))?.status === "SUBMITTED")
          .map((item) => {
            const due = dueAt(classSessions, item.week);
            return { week: item.week, due, progress: progressOf({ submission: work.get(key({ itemId: item.id, userId })), excuse: asked.get(key({ itemId: item.id, userId })), due, now }) };
          });
        const last = weeks.filter(({ progress }) => progress === "turned-in" || progress === "turned-in-late").at(-1)?.week ?? null;
        return [userId!, { section: { id, name }, weeks, last }] as const;
      });
    }),
  );
  return { sections: sections.map(({ id, name }) => ({ id, name })), of: new Map(found.flat().reverse()) };
}

export type FellowEntry = { submissionId: string; week: number; claims: Claims };
/** Something another fellow wrote about them, as the whole sentence. */
export type Thanks = { submissionId: string; from: string; week: number; text: string };
export type EntrySemester = { semesterId: string; name: string; track: string; /** The newest first. */ entries: FellowEntry[]; thanks: Thanks[] };

/** What a fellow turned in during the cohort that's going on, the newest semester first. Whoever calls it has checked managesFellow(). */
export async function loadEntrySemesters(db: Db, manager: Manager, person: { id: string; name: string; githubLogin: string | null }, now: Date): Promise<EntrySemester[]> {
  const inCohort = { memberships: { some: { userId: person.id, role: "FELLOW" as const } } };
  const semesters = await db.semester.findMany({ where: { cohort: { ...goingOn(now), ...inCohort } }, select: { id: true, ...SEMESTER_NAME, startsOn: true, sections: { where: { members: { some: { userId: person.id, role: "FELLOW" } } }, select: { track: true } }, homeworkItems: { where: { kind: "ENTRY", submissions: { some: { userId: person.id, status: "SUBMITTED" } } }, select: { track: true } } } });
  const theirs = semesters
    .sort((a, b) => Number(b.term === "SPRING") - Number(a.term === "SPRING"))
    // A track they left still has what they turned in there.
    .flatMap((semester) => [...new Set([...semester.sections, ...semester.homeworkItems].map(({ track }) => track))].map((track) => ({ semesterId: semester.id, name: semesterName(semester), track })))
    .filter((place) => managesTeams(manager, place));
  return Promise.all(
    theirs.map(async ({ semesterId, name, track }) => {
      const rows = await db.submission.findMany({ where: { userId: person.id, status: "SUBMITTED", item: { semesterId, track, kind: "ENTRY" } }, orderBy: { item: { week: "desc" } }, select: { id: true, claims: true, item: { select: { week: true } } } });
      return { semesterId, name, track: TRACK_LABELS[track], entries: rows.map(({ id, claims, item }) => ({ submissionId: id, week: item.week, claims: toClaims(claims) })), thanks: await loadThanks(db, manager, person, { semesterId, track }, now) };
    }),
  );
}

/** Where other fellows of the track named this one as who helped them. Only from the ones the reader manages too. */
async function loadThanks(db: Db, manager: Manager, person: { id: string; name: string; githubLogin: string | null }, { semesterId, track }: { semesterId: string; track: TrackName }, now: Date): Promise<Thanks[]> {
  const name = person.name.trim();
  // The way it's written inside the JSON. Without it, a name with a quote would never be found.
  const inJson = (text: string) => JSON.stringify(plain(text)).slice(1, -1);
  const wanted = [name, person.githubLogin ?? ""].map(inJson).filter(Boolean);
  if (wanted.length === 0) return [];
  // The entries of a whole track are big, so the database only sends the part about who helped, and only of the ones with the name in it.
  const [rows, sameName] = await Promise.all([
    db.$queryRaw<{ id: string; userId: string; week: number; kudos: unknown }[]>`
      SELECT s."id", s."userId", i."week", s."claims"->'kudos' AS "kudos"
      FROM "submissions" s JOIN "homework_items" i ON i."id" = s."itemId"
      WHERE i."semesterId" = ${semesterId} AND i."track"::text = ${track} AND i."kind"::text = 'ENTRY' AND s."status"::text = 'SUBMITTED' AND s."userId" <> ${person.id}
        AND EXISTS (SELECT 1 FROM unnest(${wanted}::text[]) AS w WHERE position(w IN regexp_replace(lower(s."claims"->>'kudos'), '[[:space:]]+', ' ', 'g')) > 0)
      ORDER BY i."week" DESC, s."id"`,
    name ? db.user.count({ where: { id: { not: person.id }, name: { equals: name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" }, sectionMemberships: { some: { role: "FELLOW", section: { semesterId } } } } }) : 0,
  ]);
  const writers = await db.user.findMany({ where: { id: { in: rows.map(({ userId }) => userId) }, status: { not: "CLOSED" } }, select: { id: true, name: true, githubLogin: true, cohortMemberships: placesOf(now) } });
  const mine = new Map(writers.filter(({ cohortMemberships }) => managesFellow(manager, cohortMemberships, now)).map((writer) => [writer.id, writer.name.trim() || writer.githubLogin || "No name"]));
  return rows.flatMap(({ id, userId, week, kudos }) => {
    const from = mine.get(userId);
    return from === undefined
      ? []
      : namedKudos(toClaims({ kudos }).kudos)
          .filter((kudo) => names(kudo, { name, login: person.githubLogin, sameName: sameName > 0 }))
          .map((kudo) => ({ submissionId: id, from, week, text: kudoSentence(kudo) }));
  });
}
