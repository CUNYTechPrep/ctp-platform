// What a fellow's pages read: the weeks, and one problem with their own work.
// Only published text comes out of here, and nothing from the staff-only tables.

import type { Prisma } from "../../generated/prisma/client";
import type { ExcuseStatus, SubmissionStatus } from "../../generated/prisma/enums";
import type { Db } from "../auth/store";
import { notDroppedFrom, stillHere } from "../cohorts/dropped";
import { hasToPickAgain } from "../pitches/on-the-list";
import { datesOf, isOpen as isOpenUntil, type Dates } from "../pitches/rules";
import { canViewProfile } from "../profiles/visibility";
import { RUNNER_LANGUAGES, type RunnerLanguage, type RunnerTests } from "../runner/protocol";
import type { HomeworkPlace } from "./access";
import type { DesignAnswer } from "./design-answers";
import type { Diagram } from "./diagram";
import { MAX_WHO_CHARS, toClaims, type Claims, type Entry } from "./entry";
import type { Excuse } from "./excuse-state";
import { toRunner } from "./languages";
import type { DiagramPiecesName, HomeworkKindName } from "./problem-files";
import type { SharedAnswer } from "./share-state";
import { itemsOf, loadOut, type Out } from "./out";
import { loadResults, type Results } from "./question-keys";
import { toQuestions, type Question, type Replies } from "./questions";
import { whatCounts } from "./required";
import { currentWeek, datesIn, dueAt, dueOf, type ClassDate } from "./weeks";
import { onTeams, whatCountsFor } from "./on-teams";
import { toWork, workSelect } from "./work";

/** "past-due" is not turned in and not excused. Excused work is never "turned-in-late". */
export type Progress = "not-started" | "started" | "turned-in" | "turned-in-late" | "excuse-asked" | "excused" | "past-due";
export type WeekItem = { slug: string; title: string; kind: HomeworkKindName; quiz: boolean; /** The answer is a drawing. */ drawn?: true; progress: Progress; /** Past due with something saved. Its progress doesn't say that. */ startedLate?: true; /** Flagged to share in class. */ shared: boolean; /** An Interview Prep Task. */ interviewPrep: boolean; /** They may do it, and it counts for nothing (required.ts). Never for staff, who have no homework. */ optional: boolean; /** Only project pitches have these two. */ closes?: Dates; /** Only the team tour has this one. Null while no class leaves enough time for it. */ ownDue?: Date | null; /** Something they voted for is off the list, and votes are still open. */ pickAgain?: boolean; /** A quiz they started in a section they were in before, and that isn't open in this one. */ notOut?: true };
/** The Part 1 they still have to turn in. Nothing of Part 2 is in here, not even its name. */
export type Waiting = { week: number; slug: string; title: string; /** Part 2 is optional for them. */ optional: boolean };
export type HomeworkWeek = { week: number; due: Date | null; current: boolean; items: WeekItem[]; /** One for each item that isn't open to them yet. */ waiting: Waiting[] };

type Standing = { submission: { status: SubmissionStatus; submittedAt: Date | null } | null | undefined; excuse: { status: ExcuseStatus } | null | undefined; due: Date | null; now: Date };

export function progressOf({ submission, excuse, due, now }: Standing): Progress {
  if (submission?.status === "SUBMITTED" && submission.submittedAt) return due && submission.submittedAt >= due && excuse?.status !== "APPROVED" ? "turned-in-late" : "turned-in";
  if (excuse?.status === "APPROVED") return "excused";
  if (excuse?.status === "ASKED") return "excuse-asked";
  if (due && now >= due) return "past-due";
  return submission ? "started" : "not-started";
}

/** Work can change until it's due. Work that isn't turned in yet can still change after that. */
export function canStillChange(status: SubmissionStatus | null, due: Date | null, now: Date): boolean {
  return status !== "SUBMITTED" || due === null || now < due;
}

/**
 * Whether a quiz is over in someone's section, so nothing about it can change. That goes for a draft too, unlike
 * homework. One that was never opened there counts as over: a fellow who moved keeps what they did, and no more.
 */
export const isQuizOver = ({ quiz, closings }: { quiz: boolean; closings: { closedAt: Date }[] }, isOut: boolean) => quiz && (closings.length > 0 || !isOut);

/** What is out in this section (lib/homework/out.ts). Staff see all of it. */
export const outIn = (place: HomeworkPlace, out: Out) => ({ ...itemsOf(place), id: { in: [...out.keys()] } }) satisfies Prisma.HomeworkItemWhereInput;

/** The same, and what this fellow already works on. Someone who moves to a section where it isn't out yet keeps it. */
const outFor = (place: HomeworkPlace, userId: string, out: Out) =>
  ({
    AND: [
      itemsOf(place),
      // The team tour is there while they're on a team.
      { OR: [{ id: { in: [...out.keys()] }, OR: [{ tour: null }, { tour: { not: "TEAM" } }, { semester: { teams: { some: { track: place.track, members: { some: { userId, leftAt: null } } } } } }] }, { submissions: { some: { userId } } }] },
    ],
  }) satisfies Prisma.HomeworkItemWhereInput;

/** Whose work goes on the page. Staff look at the homework, so no work is theirs there, also not from when they were a fellow. */
const workOf = (userId: string, everything: boolean) => (everything ? { id: { in: [] } } : { userId });

/**
 * What this fellow can open. Every page and route about a fellow's own work asks
 * with this, so Part 2 never leaves the server before their own Part 1 is turned in.
 */
export const openTo = (place: HomeworkPlace, userId: string, out: Out) =>
  ({
    AND: [outFor(place, userId, out), { OR: [{ opensAfterId: null }, { opensAfter: { submissions: { some: { userId, status: "SUBMITTED" } } } }] }],
  }) satisfies Prisma.HomeworkItemWhereInput;

const pickWork = (...saved: Parameters<typeof toWork>) => {
  const { body, claims, drafts, answers, replies } = toWork(...saved);
  return { body, claims, drafts, answers, replies };
};

async function classDates(db: Db, place: HomeworkPlace): Promise<ClassDate[]> {
  return db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true } });
}

/** The order everyone sees homework in: the Interview Prep Task ends its week. */
export const IN_ORDER = [{ week: "asc" }, { interviewPrep: "asc" }, { position: "asc" }] as const satisfies readonly Prisma.HomeworkItemOrderByWithRelationInput[];

/** What one week needs: its own homework, the Part 1 that something in it opens after, and what that one opens after. */
const forWeek = (week: number) => ({ OR: [{ week }, { opens: { some: { week } } }, { opens: { some: { opens: { some: { week } } } } }] }) satisfies Prisma.HomeworkItemWhereInput;

/** Every week that has something published, in order. `everything` is for staff, who read ahead. With `only` it reads and gives just that week. */
export async function loadWeeks(db: Db, place: HomeworkPlace, userId: string, now: Date, everything = false, only: number | null = null): Promise<HomeworkWeek[]> {
  const needed = only === null ? {} : forWeek(only);
  const out = await loadOut(db, place, now, needed);
  const [items, classes, teams] = await Promise.all([
    db.homeworkItem.findMany({
      where: { AND: [everything ? outIn(place, out) : outFor(place, userId, out), needed] },
      orderBy: [...IN_ORDER],
      select: {
        id: true,
        slug: true,
        week: true,
        kind: true,
        quiz: true,
        diagrams: true,
        ...datesIn(place.sectionId),
        interviewPrep: true,
      tour: true,
        opensAfterId: true,
        submissions: { where: workOf(userId, everything), select: { status: true, submittedAt: true, version: { select: { title: true } }, shareFlag: { select: { id: true } } } },
        excuses: { where: workOf(userId, everything), select: { status: true } },
      },
    }),
    classDates(db, place),
    everything ? null : onTeams(db, place, [userId]),
  ]);
  const current = currentWeek(classes, now);
  const weeks = new Map<number, HomeworkWeek>();
  const byId = new Map(items.map((item) => [item.id, item]));
  const titleOf = (item: (typeof items)[number]) => item.submissions[0]?.version.title ?? out.get(item.id)!.newest.title;
  /** The same rule as openTo. */
  const isOpen = ({ opensAfterId }: (typeof items)[number]) => everything || opensAfterId === null || byId.get(opensAfterId)?.submissions[0]?.status === "SUBMITTED";
  for (const item of items) {
    const first = isOpen(item) ? null : byId.get(item.opensAfterId!);
    // With Part 1 closed too, this would give away its name.
    if (first === undefined || (first && !isOpen(first))) continue;
    const { optional, due } = everything ? { optional: false, due: dueOf(item, classes) } : whatCounts({ ...item, due: dueOf(item, classes), classes }, teams?.get(userId));
    const week = weeks.get(item.week) ?? { week: item.week, due: dueAt(classes, item.week), current: item.week === current, items: [], waiting: [] };
    weeks.set(item.week, week);
    if (first) {
      week.waiting.push({ week: first.week, slug: first.slug, title: titleOf(first), optional });
      continue;
    }
    const submission = item.submissions[0];
    const closes = item.kind === "PITCH" ? datesOf(item.projectDates[0], dueAt(classes, item.week)) : null;
    const pickAgain = closes !== null && !everything && isOpenUntil(closes.votes, now) && (await hasToPickAgain(db, place, userId, item.id));
    const progress = progressOf({ submission, excuse: item.excuses[0], due, now });
    week.items.push({ slug: item.slug, title: titleOf(item), interviewPrep: item.interviewPrep, optional, kind: item.kind, quiz: item.quiz, ...(item.diagrams !== "NONE" && { drawn: true as const }), progress, ...(progress === "past-due" && submission ? { startedLate: true as const } : {}), shared: Boolean(submission?.shareFlag), ...(closes && { closes }), ...(!everything && !optional && item.tour === "TEAM" && { ownDue: due }), ...(pickAgain && { pickAgain }), ...(item.quiz && !out.has(item.id) && { notOut: true as const }) });
  }
  return [...weeks.values()].filter(({ week }) => only === null || week === only);
}

export type ProblemWork = {
  status: SubmissionStatus;
  submittedAt: Date | null;
  updatedAt: Date;
  /** The name of the last save, so the page knows its own when the answer got lost. */
  saveId: string | null;
  body: string;
  claims: Claims;
  drafts: Partial<Record<RunnerLanguage, string>>;
  answers: DesignAnswer[];
  replies: Replies;
};

export type Problem = {
  itemId: string;
  versionId: string;
  week: number;
  slug: string;
  kind: HomeworkKindName;
  title: string;
  prompt: string;
  appMap: Diagram | null;
  hintsOn: boolean;
  /** What they draw their answer with. */
  diagrams: DiagramPiecesName;
  /** Null when it's optional for them. */
  due: Date | null;
  /** An Interview Prep Task that they don't have to do. */
  optional: boolean;
  /** Null for writing. */
  code: { starters: Record<RunnerLanguage, string>; /** The ones it's in. The others have no text. */ languages: RunnerLanguage[]; tests: RunnerTests; language: RunnerLanguage } | null;
  packages: string[];
  dataFiles: DataFileToRead[];
  /** The code an Interview Prep Task starts from. The download is app/api/homework/items/[id]/starter. */
  starterRepo: { bytes: number } | null;
  /** The earlier part with the code that this one goes on with. */
  startsFrom: { week: number; slug: string; title: string; versionId: string } | null;
  work: ProblemWork | null;
  excuse: Excuse | null;
  quiz: boolean;
  /** Nothing about it can change anymore. Only for a quiz. */
  quizOver: boolean;
  /** Null when it isn't a set of questions, and for a quiz they missed: other sections may still have to do it. */
  questions: Question[] | null;
  /** How they did, once it's turned in and can't change (question-keys.ts). */
  results: Results | null;
  /** Set when their answer was flagged to share in class. */
  shared: SharedAnswer | null;
  /** For the weekly entry, the ones from other weeks. */
  entries: Entry[];
};

/** What the page says of a dataset. The download is app/api/homework/items/[id]/data/[name]. */
export type DataFileToRead = { name: string; bytes: number };

/** What a page shows of a version. Used by the fellow's page and the instructor's preview, so the two can't differ. */
export const versionSelect = {
  id: true,
  title: true,
  prompt: true,
  appMap: true,
  testParams: true,
  packages: true,
  dataFiles: { orderBy: { name: "asc" }, select: { name: true, bytes: true } },
  starterRepo: { select: { bytes: true } },
  questions: true,
  starters: { select: { language: true, functionName: true, code: true } },
  testCases: { orderBy: { position: "asc" }, select: { name: true, note: true, input: true, expected: true } },
} as const satisfies Prisma.HomeworkVersionSelect;

type VersionRow = Prisma.HomeworkVersionGetPayload<{ select: typeof versionSelect }>;

export function toProblemCode(version: VersionRow, language: RunnerLanguage): Problem["code"] {
  const starter = (wanted: RunnerLanguage) => version.starters.find((row) => toRunner(row.language) === wanted);
  const languages = RUNNER_LANGUAGES.filter(starter);
  if (languages.length === 0) return null;
  const [typescript, python] = [starter("typescript"), starter("python")];
  type Test = RunnerTests["tests"][number];
  return {
    starters: { typescript: typescript?.code ?? "", python: python?.code ?? "" },
    languages,
    tests: {
      function: { typescript: typescript?.functionName ?? "", python: python?.functionName ?? "" },
      params: version.testParams,
      tests: version.testCases.map((test) => ({ name: test.name, note: test.note || undefined, input: test.input as Test["input"], expected: (test.expected as { value: Test["expected"] }).value })),
    },
    language: languages.includes(language) ? language : languages[0]!,
  };
}

/** The weekly entries someone turned in, newest first. When somebody else reads them, `mayRead` is asked about each one, by the section its item is for. */
export async function loadEntries(db: Db, semesterId: string, userId: string, mayRead: (sectionId: string | null) => boolean = () => true): Promise<Entry[]> {
  const rows = await db.submission.findMany({
    where: { userId, status: "SUBMITTED", item: { semesterId, kind: "ENTRY" } },
    orderBy: { item: { week: "desc" } },
    select: { id: true, claims: true, item: { select: { week: true, sectionId: true } } },
  });
  return rows.filter(({ item }) => mayRead(item.sectionId)).map(({ id, claims, item }) => ({ submissionId: id, week: item.week, claims: toClaims(claims) }));
}

const helperSelect = { id: true, name: true, status: true, githubLogin: true, profile: { select: { visibility: true, publicId: true } } } satisfies Prisma.UserSelect;

/**
 * Every other fellow in the cohort, in all its sections, by name. Two with the same name in one section have their
 * GitHub login too. Someone with a private profile or a suspended account isn't in here, the same as in the directory.
 * Fellows can type any name themselves. `to` is the public id of their profile, once they have one: kudos with it reach that fellow.
 */
export async function loadHelpers(db: Db, { cohortId, semesterId }: Pick<HomeworkPlace, "cohortId" | "semesterId">, userId: string): Promise<{ name: string; section: string; to?: string }[]> {
  const rows = await db.sectionMember.findMany({ where: { role: "FELLOW", section: { semesterId }, ...stillHere(cohortId) }, select: { githubLogin: true, user: { select: helperSelect }, section: { select: { name: true } } } });
  // Someone who signed in and hasn't opened their homework yet isn't linked to their place, and can still have a private profile.
  const accounts = await db.user.findMany({ where: { githubLogin: { in: rows.flatMap(({ user, githubLogin }) => (user ? [] : [githubLogin])) } }, select: helperSelect });
  const dropped = await db.user.findMany({ where: { id: { in: accounts.map(({ id }) => id) }, NOT: notDroppedFrom(cohortId) }, select: { githubLogin: true } });
  const fellows = rows
    .filter(({ githubLogin }) => !dropped.some((one) => one.githubLogin === githubLogin))
    .map((row) => ({ ...row, user: row.user ?? accounts.find((account) => account.githubLogin === row.githubLogin) }))
    .filter(({ user }) => !user || (user.id !== userId && user.status === "ACTIVE" && canViewProfile({ userId, roles: ["FELLOW"], dropped: false }, { userId: user.id, visibility: user.profile?.visibility ?? "PLATFORM", dropped: false })))
    .map(({ githubLogin, user, section }) => ({ login: githubLogin, name: user?.name.trim() || githubLogin, section: section.name, to: user?.profile?.publicId }));
  const sameName = (one: (typeof fellows)[number]) => fellows.filter(({ name }) => name.toLowerCase() === one.name.toLowerCase()).length > 1;
  return fellows
    .map((one) => ({ name: (sameName(one) ? `${one.name} (${one.login})` : one.name).slice(0, MAX_WHO_CHARS), section: one.section, ...(one.to && { to: one.to }) }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.section.localeCompare(b.section));
}

/**
 * The first part of an Interview Prep Task, when that's the one with the starter code. Everyone who has a later part turned in the
 * ones before it. `reader` gets the version that's on their own page. The preview of a draft has none, and gets the newest.
 */
export async function loadStart(db: Db, opensAfterId: string | null, reader: { place: HomeworkPlace; userId: string; now: Date } | null): Promise<Problem["startsFrom"]> {
  const seen = new Set<string>();
  for (let id = opensAfterId; id !== null && !seen.has(id); ) {
    seen.add(id);
    const own: { versionId: string } | null = reader && (await db.submission.findUnique({ where: { itemId_userId: { itemId: id, userId: reader.userId } }, select: { versionId: true } }));
    const onPage: string | null = reader && (own?.versionId ?? (await loadOut(db, reader.place, reader.now, { id })).get(id)?.newest.id ?? "");
    const first: { week: number; slug: string; opensAfterId: string | null; versions: { id: string; title: string; starterRepo: { versionId: string } | null }[] } | null = await db.homeworkItem.findUnique({
      where: { id },
      select: { week: true, slug: true, opensAfterId: true, versions: { where: onPage === null ? {} : { id: onPage }, orderBy: { number: "desc" }, take: 1, select: { id: true, title: true, starterRepo: { select: { versionId: true } } } } },
    });
    if (first?.versions[0]?.starterRepo) return { week: first.week, slug: first.slug, title: first.versions[0].title, versionId: first.versions[0].id };
    id = first?.opensAfterId ?? null;
  }
  return null;
}

/** One problem, in the version this fellow started with, or the newest published one. Null when there is nothing they may see. `everything` is for staff. */
export async function loadProblem(db: Db, place: HomeworkPlace, userId: string, week: number, slug: string, everything = false, now = new Date()): Promise<Problem | null> {
  const out = await loadOut(db, place, now, { week });
  const item = await db.homeworkItem.findFirst({
    where: { ...(everything ? outIn(place, out) : openTo(place, userId, out)), week, slug },
    select: {
      id: true,
      week: true,
      slug: true,
      kind: true,
      quiz: true,
      interviewPrep: true,
      tour: true,
      opensAfterId: true,
      ...datesIn(place.sectionId),
      diagrams: true,
      submissions: { where: workOf(userId, everything), select: { versionId: true, status: true, submittedAt: true, updatedAt: true, saveId: true, ...workSelect, shareFlag: { select: { note: true } } } },
      excuses: { where: workOf(userId, everything), select: { status: true, reason: true } },
    },
  });
  if (!item) return null;
  const submission = item.submissions[0] ?? null;
  const [version, classes, lastUsed] = await Promise.all([
    db.homeworkVersion.findUniqueOrThrow({
      where: { id: submission?.versionId ?? out.get(item.id)!.newest.id },
      select: { ...versionSelect, hintsOn: true },
    }),
    classDates(db, place),
    submission?.language ? null : db.submission.findFirst({ where: { userId, language: { not: null } }, orderBy: { updatedAt: "desc" }, select: { language: true } }),
  ]);

  const language = submission?.language ?? lastUsed?.language;
  const { optional, due } = everything ? { optional: false, due: dueOf(item, classes) } : await whatCountsFor(db, place, userId, { ...item, due: dueOf(item, classes), classes });
  const quizOver = isQuizOver(item, out.has(item.id));
  const questions = item.kind === "QUESTIONS" ? toQuestions(version.questions) : null;
  const work = submission && pickWork(submission, item.diagrams);
  const isFinal = submission?.status === "SUBMITTED" && (quizOver || !canStillChange(submission.status, due, now));
  return {
    quiz: item.quiz,
    quizOver: quizOver && !everything,
    questions: quizOver && !submission && !everything ? null : questions,
    results: questions && work && isFinal ? await loadResults(db, { itemId: item.id, versionId: version.id, questions, replies: work.replies, now }) : null,
    itemId: item.id,
    versionId: version.id,
    week: item.week,
    slug: item.slug,
    kind: item.kind,
    title: version.title,
    prompt: version.prompt,
    appMap: version.appMap as Diagram | null,
    hintsOn: (out.get(item.id)?.newest ?? version).hintsOn,
    diagrams: item.diagrams,
    due,
    optional,
    packages: version.packages,
    dataFiles: version.dataFiles,
    starterRepo: version.starterRepo,
    startsFrom: item.kind === "REPO" ? await loadStart(db, item.opensAfterId, { place, userId, now }) : null,
    code: toProblemCode(version, language ? toRunner(language) : "typescript"),
    excuse: item.excuses[0] ?? null,
    shared: submission?.shareFlag ? { note: submission.shareFlag.note } : null,
    entries: item.kind === "ENTRY" && !everything ? (await loadEntries(db, place.semesterId, userId)).filter((entry) => entry.week !== item.week) : [],
    work: submission && {
      status: submission.status,
      submittedAt: submission.submittedAt,
      updatedAt: submission.updatedAt,
      saveId: submission.saveId,
      ...work!,
    },
  };
}
