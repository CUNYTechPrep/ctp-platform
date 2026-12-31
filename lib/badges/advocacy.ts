// The weekly entries of fellows, put together for whoever decides about their level: the staff of their track, and the
// instructors who teach it now. Everyone here is someone whose badges the reader may change (managesFellow), and only
// the semesters and tracks they manage count (managesTeams). Only what's turned in is read, never a draft.
// A fellow has their own on their dashboard, with the kudos that were written for them to read.
// Who else may read homework is in lib/homework/access.ts.

import { managesFellow, managesTeams, type Manager } from "../admin/managers";
import { fellowPlaces } from "../admin/scope";
import type { Db } from "../auth/store";
import { notDroppedFrom, stillHere } from "../cohorts/dropped";
import { loadOutcomes, type ClassOutcome } from "../attendance/service";
import { checkPulls, type PullChecks } from "../github/pull-checks";
import { goingOn } from "../going-on";
import type { HomeworkPlace } from "../homework/access";
import { kudoSentence, namedKudos, toClaims, type Claims, type Kudo } from "../homework/entry";
import { progressOf } from "../homework/fellow";
import { isSettled } from "../homework/progress";
import { itemsOf, loadOut } from "../homework/out";
import { whatCounts } from "../homework/required";
import { datesIn, dueAt, dueOf } from "../homework/weeks";
import { onTeams } from "../homework/on-teams";
import { TRACK_LABELS, type TrackName } from "../permissions";
import { runningTerm, SEMESTER_NAME, semesterName, semesterNow } from "../semesters";
import { TEAM_BADGES } from "../team-badges/sets";
import type { EntryFeedback } from "./evidence";
import { badgesFrom } from "./badges";
import { feedbackOn, forTheFellow } from "./feedback";
import { checkIns } from "./check-in";
import { isReady, sprintsOver, type SprintOver } from "./ready";
import { names, plain, type EntryWeek } from "./standing";
import { towardNext, type TowardNext } from "./toward";
import { countWeeks } from "./weeks";

const placesOf = (now: Date) => ({ ...fellowPlaces(now), select: { ...fellowPlaces(now).select, cohortId: true } });

export type SectionChoice = { id: string; name: string };
export type Standings = { sections: SectionChoice[]; /** Whether any of these sections has sprints, so someone can be ready for the next level. */ sprints: boolean; /** By account. Someone who isn't in a section, or was dropped, isn't in it. */ of: Map<string, { section: SectionChoice; place: HomeworkPlace; weeks: EntryWeek[]; last: number | null; /** The sprints that are over, by the calendar of the section they're in now. */ over: SprintOver[]; /** Ready to be looked at for the next level. False when nobody asked for it. */ ready: boolean; /** What their accepted evidence shows for the next level. Null when nobody asked for it, and on a track without the ladder. */ toward: TowardNext | null; /** Why it's worth asking how it's going. Empty for a reader who doesn't teach them, and when nobody asked. */ checkIns: string[] }> };

/** Where the fellows someone manages are with their entries this semester. `review` reads the rest of their homework too, to say who's ready for the next level. */
export async function loadStandings(db: Db, manager: Manager, now: Date, review = false): Promise<Standings> {
  const all = await db.section.findMany({
    where: { semester: semesterNow(now) },
    orderBy: [{ track: "asc" }, { slug: "asc" }],
    select: { id: true, name: true, slug: true, track: true, cohortId: true, semesterId: true, semester: { select: { term: true } }, cohort: { select: { semesters: { select: { term: true, startsOn: true } } } }, classSessions: { select: { week: true, startsAt: true } } },
  });
  const sections = all.filter(({ semester, semesterId, track, cohort }) => {
    // Prisma reads these a moment after the section, so one that was just deleted is missing.
    if (!semester || !cohort) return false;
    const running = runningTerm(cohort.semesters, now);
    return (running === null || running === semester.term) && managesTeams(manager, { semesterId, track });
  });
  const found = await Promise.all(
    sections.map(async ({ id, name, slug, semesterId, track, cohortId, classSessions }) => {
      const place = { semesterId, track, sectionId: id };
      const teaches = manager.teaches.some((taught) => taught.semesterId === semesterId && taught.track === track);
      const wanted = review ? {} : { kind: "ENTRY" as const };
      const [out, members] = await Promise.all([
        loadOut(db, place, now, wanted),
        db.sectionMember.findMany({ where: { sectionId: id, role: "FELLOW", userId: { not: null }, ...stillHere(cohortId) }, select: { userId: true, user: { select: { status: true, badges: { where: { kind: "LEVEL" }, select: { kind: true, level: true, levelAt: true } }, cohortMemberships: placesOf(now) } } } }),
      ]);
      const mine = members.filter(({ user }) => user !== null && user.status !== "CLOSED" && managesFellow(manager, user.cohortMemberships, now));
      const theirs = { userId: { in: mine.map(({ userId }) => userId!) } };
      const items = await db.homeworkItem.findMany({
        // As on their own page (loadWeeks): what's out here, and what someone who moved here brought along.
        where: { AND: [itemsOf(place), wanted, { OR: [{ id: { in: [...out.keys()] } }, ...(review ? [{ submissions: { some: theirs } }] : [])] }] },
        orderBy: [{ week: "asc" }, { position: "asc" }],
        select: { id: true, week: true, kind: true, quiz: true, ...datesIn(id), opensAfterId: true, interviewPrep: true, tour: true },
      });
      // Also what something opens after, or an entry that waits for other homework never opens here.
      const about = { itemId: { in: items.flatMap(({ id, opensAfterId }) => (opensAfterId ? [id, opensAfterId] : [id])) }, ...theirs };
      const [submissions, excuses, outcomes, teams, answered, alone] = await Promise.all([
        db.submission.findMany({ where: about, select: { itemId: true, userId: true, status: true, submittedAt: true } }),
        db.excuseRequest.findMany({ where: about, select: { itemId: true, userId: true, status: true } }),
        review ? loadOutcomes(db, mine.map(({ userId }) => userId!), place) : new Map<string, ClassOutcome[]>(),
        onTeams(db, place, mine.map(({ userId }) => userId!)),
        // Someone who changed sections keeps what was accepted in the one before, as on their own page.
        review ? db.submission.findMany({ where: { ...theirs, status: "SUBMITTED", item: { semesterId, track, kind: "ENTRY" }, feedback: { some: { accepted: true } } }, select: { userId: true, claims: true, item: { select: { week: true } }, feedback: true } }) : [],
        review && teaches ? db.submission.findMany({ where: { ...about, status: "SUBMITTED", item: { kind: "ENTRY" }, claims: { path: ["kudos", "noOne"], equals: true } }, select: { userId: true, item: { select: { week: true } } } }) : [],
      ]);
      const past = sprintsOver(track, classSessions, now);
      const over = review ? past : [];
      const key = ({ itemId, userId }: { itemId: string; userId: string | null }) => `${userId} ${itemId}`;
      const [work, asked] = [new Map(submissions.map((row) => [key(row), row])), new Map(excuses.map((row) => [key(row), row]))];
      return mine.map(({ userId, user }) => {
        const workOn = (itemId: string) => work.get(key({ itemId, userId }));
        const all = items
          .map((item) => ({ ...item, counts: whatCounts({ ...item, due: dueOf(item, classSessions), classes: classSessions }, teams.get(userId!)) }))
          .filter((item) => !item.counts.optional && (out.has(item.id) || workOn(item.id)) && (item.opensAfterId === null || workOn(item.opensAfterId)?.status === "SUBMITTED"))
          .map((item) => {
            const { due } = item.counts;
            const progress = progressOf({ submission: workOn(item.id), excuse: asked.get(key({ itemId: item.id, userId })), due, now });
            // A quiz can be over before the rest of its week is due.
            return { kind: item.kind, week: item.week, due: dueAt(classSessions, item.week), ownDue: item.tour === "TEAM" ? due : item.projectDates[0]?.votesDueAt, progress, open: due === null || due > now || isSettled(progress) };
          });
        const weeks = all.filter(({ kind }) => kind === "ENTRY").map(({ week, due, progress }) => ({ week, due, progress }));
        const [badge] = user!.badges;
        const counts = countWeeks(all, now);
        const ready = review && all.every(({ open }) => open) && isReady({ level: badge?.level ?? 1, levelAt: badge?.levelAt ?? null, over, outcomes: outcomes.get(userId!), weeks: counts });
        const entries = answered.filter((one) => one.userId === userId).map(({ claims, item, feedback }) => ({ week: item.week, feedback: feedbackOn(toClaims(claims), feedback) }));
        const toward = review && TEAM_BADGES[track] ? towardNext({ level: badgesFrom(user!.badges).level, levelAt: badge?.levelAt ?? null, entries, weeks: counts, over }) : null;
        const inBy = weeks.filter(({ progress }) => progress === "turned-in" || progress === "turned-in-late").map(({ week }) => ({ week, noOne: alone.some((one) => one.userId === userId && one.item.week === week) }));
        const last = weeks.filter(({ progress }) => progress === "turned-in" || progress === "turned-in-late").at(-1)?.week ?? null;
        return [userId!, { section: { id, name }, place: { sectionId: id, sectionName: name, sectionSlug: slug, cohortId, semesterId, track }, weeks, last, over: past, ready, toward, checkIns: teaches ? checkIns({ toward, over, entries: inBy }) : [] }] as const;
      });
    }),
  );
  return { sections: sections.map(({ id, name }) => ({ id, name })), sprints: sections.some(({ track }) => TEAM_BADGES[track]), of: new Map(found.flat().reverse()) };
}

export type FellowEntry = { submissionId: string; week: number; claims: Claims; /** What whoever decides about their level said about each part. */ feedback: EntryFeedback; /** What we know about the pull requests they linked. Only for whoever decides about their level. */ checks?: PullChecks };
/** Something another fellow wrote about them, as the whole sentence. */
export type Thanks = { submissionId: string; from: string; week: number; text: string; /** Whether the fellow it's about reads it too: only when the writer picked them from the list. */ seen: boolean };
export type EntrySemester = { semesterId: string; name: string; track: string; /** The newest first. */ entries: FellowEntry[]; thanks: Thanks[] };

type Person = { id: string; name: string; githubLogin: string | null; publicId: string | null };

/** The semesters of the cohort that's going on where someone is a fellow, the newest first. A track they left still has what they turned in there. */
export async function semestersOf(db: Db, userId: string, now: Date) {
  const inCohort = { memberships: { some: { userId, role: "FELLOW" as const } } };
  const semesters = await db.semester.findMany({ where: { cohort: { ...goingOn(now), ...inCohort } }, select: { id: true, cohortId: true, ...SEMESTER_NAME, startsOn: true, sections: { where: { members: { some: { userId, role: "FELLOW" } } }, select: { track: true } }, homeworkItems: { where: { kind: "ENTRY", submissions: { some: { userId, status: "SUBMITTED" } } }, select: { track: true } } } });
  return semesters
    .sort((a, b) => Number(b.term === "SPRING") - Number(a.term === "SPRING"))
    .flatMap((semester) => [...new Set([...semester.sections, ...semester.homeworkItems].map(({ track }) => track))].map((track) => ({ semesterId: semester.id, cohortId: semester.cohortId, name: semesterName(semester), track })));
}

async function turnedIn(db: Db, userId: string, { semesterId, track }: { semesterId: string; track: TrackName }): Promise<FellowEntry[]> {
  const rows = await db.submission.findMany({ where: { userId, status: "SUBMITTED", item: { semesterId, track, kind: "ENTRY" } }, orderBy: { item: { week: "desc" } }, select: { id: true, claims: true, item: { select: { week: true } }, feedback: true } });
  return rows.map(({ id, claims: saved, item, feedback }) => {
    const claims = toClaims(saved);
    return { submissionId: id, week: item.week, claims, feedback: feedbackOn(claims, feedback) };
  });
}

async function withChecks(db: Db, userId: string, entries: FellowEntry[]): Promise<FellowEntry[]> {
  const checks = await checkPulls(db, userId, entries.map(({ claims }) => claims));
  return entries.map((entry, at) => ({ ...entry, checks: checks[at] }));
}

/** What a fellow turned in during the cohort that's going on, the newest semester first. Whoever calls it has checked managesFellow(). */
export async function loadEntrySemesters(db: Db, manager: Manager, person: Person, now: Date): Promise<EntrySemester[]> {
  const theirs = (await semestersOf(db, person.id, now)).filter((place) => managesTeams(manager, place));
  return Promise.all(theirs.map(async ({ semesterId, name, track }) => ({ semesterId, name, track: TRACK_LABELS[track], entries: await withChecks(db, person.id, await turnedIn(db, person.id, { semesterId, track })), thanks: await loadThanks(db, manager, person, { semesterId, track }, now) })));
}

/** The same for the fellow themselves, without the kudos. */
export async function loadOwnEntries(db: Db, userId: string, now: Date): Promise<Omit<EntrySemester, "thanks">[]> {
  return Promise.all((await semestersOf(db, userId, now)).map(async ({ semesterId, name, track }) => ({ semesterId, name, track: TRACK_LABELS[track], entries: (await turnedIn(db, userId, { semesterId, track })).map((entry) => ({ ...entry, feedback: forTheFellow(entry.feedback) })) })));
}

/** The kudos of the fellow themselves, the newest semester first: only the ones they were picked for, from either track. None while they're dropped. */
export async function loadOwnKudos(db: Db, { id, publicId, dropped }: { id: string; publicId: string; dropped: boolean }, now: Date): Promise<Thanks[]> {
  if (dropped) return [];
  // Someone who changed tracks has two of these for one semester, with the same kudos.
  const mine = (await semestersOf(db, id, now)).filter((one, index, all) => all.findIndex(({ semesterId }) => semesterId === one.semesterId) === index);
  return (await Promise.all(mine.map((place) => loadOwnThanks(db, { id, publicId }, place)))).flat();
}

type KudosRow = { id: string; userId: string; week: number; kudos: unknown };

/** The entries of a semester with one of these in the part about who helped. They're big, so the database only sends that part. */
const entriesWith = (db: Db, wanted: string[], { semesterId, track, not }: { semesterId: string; track: TrackName | null; not: string }) =>
  db.$queryRaw<KudosRow[]>`
      SELECT s."id", s."userId", i."week", s."claims"->'kudos' AS "kudos"
      FROM "submissions" s JOIN "homework_items" i ON i."id" = s."itemId"
      WHERE i."semesterId" = ${semesterId} AND (${track}::text IS NULL OR i."track"::text = ${track}) AND i."kind"::text = 'ENTRY' AND s."status"::text = 'SUBMITTED' AND s."userId" <> ${not}
        AND EXISTS (SELECT 1 FROM unnest(${wanted}::text[]) AS w WHERE position(w IN regexp_replace(lower(s."claims"->>'kudos'), '[[:space:]]+', ' ', 'g')) > 0)
      ORDER BY i."week" DESC, s."id"`;

const WRITER = { id: true, name: true, githubLogin: true } as const;
const nameOf = ({ name, githubLogin }: { name: string; githubLogin: string | null }) => name.trim() || githubLogin || "No name";

function toThanks(rows: KudosRow[], writers: ReadonlyMap<string, string>, isTheirs: (kudo: Kudo) => boolean, publicId: string | null): Thanks[] {
  return rows.flatMap(({ id, userId, week, kudos }) => {
    const from = writers.get(userId);
    return from === undefined ? [] : namedKudos(toClaims({ kudos }).kudos).filter(isTheirs).map((kudo) => ({ submissionId: id, from, week, text: kudoSentence(kudo), seen: publicId !== null && kudo.to === publicId }));
  });
}

/** Where other fellows of the track named this one as who helped them. Only from the ones the reader manages too. */
async function loadThanks(db: Db, manager: Manager, person: Person, { semesterId, track }: { semesterId: string; track: TrackName }, now: Date): Promise<Thanks[]> {
  const name = person.name.trim();
  // The way it's written inside the JSON. Without it, a name with a quote would never be found.
  const inJson = (text: string) => JSON.stringify(plain(text)).slice(1, -1);
  const wanted = [name, person.githubLogin ?? "", person.publicId ?? ""].map(inJson).filter(Boolean);
  if (wanted.length === 0) return [];
  const [rows, sameName] = await Promise.all([
    entriesWith(db, wanted, { semesterId, track, not: person.id }),
    name ? db.user.count({ where: { id: { not: person.id }, name: { equals: name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" }, sectionMemberships: { some: { role: "FELLOW", section: { semesterId } } } } }) : 0,
  ]);
  const writers = await db.user.findMany({ where: { id: { in: rows.map(({ userId }) => userId) }, status: { not: "CLOSED" } }, select: { ...WRITER, cohortMemberships: placesOf(now) } });
  const mine = new Map(writers.filter(({ cohortMemberships }) => managesFellow(manager, cohortMemberships, now)).map((writer) => [writer.id, nameOf(writer)]));
  // Someone who was picked from the list is that fellow, whatever anyone is called now.
  return toThanks(rows, mine, (kudo) => (kudo.to ? kudo.to === person.publicId : names(kudo, { name, login: person.githubLogin, sameName: sameName > 0 })), person.publicId);
}

/** The kudos a fellow reads about themselves. By the profile the writer picked and never by name, because anyone can change their own name. */
async function loadOwnThanks(db: Db, { id, publicId }: { id: string; publicId: string }, { semesterId, cohortId }: { semesterId: string; cohortId: string }): Promise<Thanks[]> {
  if (!publicId) return [];
  const rows = await entriesWith(db, [publicId.toLowerCase()], { semesterId, track: null, not: id });
  const writers = await db.user.findMany({ where: { AND: [{ id: { in: rows.map(({ userId }) => userId) }, status: "ACTIVE" }, notDroppedFrom(cohortId)] }, select: WRITER });
  return toThanks(rows, new Map(writers.map((writer) => [writer.id, nameOf(writer)])), ({ to }) => to === publicId, publicId);
}
