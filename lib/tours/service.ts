// A tour is homework that shows a fellow around. Each step is checked here and saved on their own submission, and the last one turns it in. What they
// type in the practice problem never gets here.

import type { Db, Tx } from "../auth/store";
import { LADDER, nowAndNext, usesLadder } from "../badges/ladder";
import { badgesFrom, LEVELS } from "../badges/badges";
import { fileOf } from "../class-docs/files";
import type { HomeworkPlace } from "../homework/access";
import { nextUpdate } from "../homework/drafts";
import { settleExcuse } from "../homework/excuses";
import { openTo } from "../homework/fellow";
import { lockFellow } from "../homework/hints";
import { loadOut } from "../homework/out";
import { formatClassTime } from "../homework/weeks";
import { notDroppedFrom, stillHere } from "../cohorts/dropped";
import { canBrainstorm } from "../brainstorm/service";
import { onTeam } from "../team-badges/access";
import { weeksInWords } from "../team-badges/board";
import { sprintsNow } from "../team-badges/roles";
import { rolesOf } from "../roles";
import { isDone, isStep, PLATFORM_STEPS, TEAM_STEPS, type PlatformPage, type StepId, type TeamPage, type TourName, type TourPage } from "./steps";
import { TEAM_ANSWERS, TEAM_QUESTIONS } from "./team";

export type Who = { place: HomeworkPlace; userId: string; itemId: string };
export type StepResult = { ok: true; page: TourPage } | { ok: false; status: 404 | 409 | 422; message: string };

/** What a level asks for with agents. Not in order, so the place in the list doesn't give it away. */
const LEVELS_TO_PICK = [3, 1, 4, 2] as const satisfies typeof LEVELS[number][];

type Right = Partial<Record<StepId, string>>;
type About = { page: Omit<PlatformPage, "done" | "turnedIn"> | Omit<TeamPage, "done" | "turnedIn">; /** What's right, for the steps with an answer. */ right: Right };

async function platformTour(db: Tx, { place, userId }: Who, week: number): Promise<About> {
  const profile = await db.profile.findUnique({ where: { userId }, select: { avatarKey: true, visibility: true } });
  const badges = await db.badge.findMany({ where: { userId }, select: { kind: true, level: true } });
  const classes = await db.classSession.findMany({ where: { sectionId: place.sectionId, week: { gt: week, lte: week + 4 } }, orderBy: { startsAt: "asc" }, select: { week: true, startsAt: true } });
  const asked = classes.length > 2 ? classes.find((one) => one.week === week + 2) : undefined;
  return {
    page: {
      tour: "PLATFORM",
      steps: PLATFORM_STEPS.filter((step) => (step === "syllabus" ? fileOf(place.track) !== null : step === "level" ? usesLadder(place.track) : true)),
      profile: { picture: Boolean(profile?.avatarKey), visibility: profile?.visibility ?? "PLATFORM" },
      classOf: asked ? { week: asked.week, choices: classes.map(({ week: id, startsAt }) => ({ id: String(id), text: formatClassTime(startsAt) })) } : null,
      levels: LEVELS_TO_PICK.map((level) => ({ id: String(level), text: LADDER[level].agents })),
    },
    right: { ...(asked && { syllabus: String(asked.week) }), level: String(nowAndNext(badgesFrom(badges).level).at(-1)!.level) },
  };
}

/** The team someone is on now. With more than one, the one that plans here, because it has the most to see. */
async function teamTour(db: Tx, { place, userId }: Who, looking: boolean, now: Date): Promise<About> {
  const [team] = looking
    ? []
    : await db.team.findMany({
        where: { AND: [onTeam(userId, now), { semesterId: place.semesterId, track: place.track }] },
        orderBy: [{ noProject: "asc" }, { plansHere: "desc" }, { id: "asc" }],
        select: { id: true, name: true, semesterId: true, track: true, sectionId: true, cohortId: true, plansHere: true, noProject: true },
      });
  const plans = team ? team.plansHere && !team.noProject : looking;
  // The same people as on the team's page.
  const count = team ? await db.teamMember.count({ where: { teamId: team.id, leftAt: null, user: { AND: [{ status: { not: "CLOSED" } }, notDroppedFrom(team.cohortId)] } } }) : 4;
  const sprints = plans ? await sprintsNow(db as unknown as Db, team ?? { ...place, sectionId: place.sectionId }, now) : [];
  const sprint = sprints.find(({ is }) => is !== "over") ?? sprints.at(-1);
  // The board is the one of this team, and the link opens it.
  const canOpen = async (teamId: string) => canBrainstorm(db as unknown as Db, { userId, teamId, roles: rolesOf(await db.user.findUniqueOrThrow({ where: { id: userId }, select: { role: true, extraRoles: true } })) }, now);
  const brainstorm = looking || (team !== undefined && plans && (await canOpen(team.id)));
  const has = { people: true, plan: sprint !== undefined, standup: plans, brainstorm, recap: true };
  // So the right one isn't always in the same place.
  const from = Math.max(1, count - (count % 3));
  return {
    page: {
      tour: "TEAM",
      steps: team || looking ? TEAM_STEPS.filter((step) => has[step]) : [],
      team: team?.name ?? null,
      ...(team && brainstorm && { board: team.id }),
      people: [0, 1, 2, 3].map((more) => ({ id: String(from + more), text: String(from + more) })),
      sprint: sprint ? { sprint: sprint.sprint, weeks: sprints.map((one) => ({ id: String(one.sprint), text: weeksInWords(one.weeks) })) } : null,
      ...TEAM_QUESTIONS,
    },
    right: { people: String(count), ...(sprint && { plan: String(sprint.sprint) }), ...TEAM_ANSWERS },
  };
}

/** `tour` is the item's. */
const loadAbout = (db: Tx, who: Who, { tour, week }: { tour: TourName | null; week: number }, looking: boolean, now: Date) => (tour === "TEAM" ? teamTour(db, who, looking, now) : platformTour(db, who, week));

const pageOf = ({ page }: About, saved: { steps: string[]; submittedAt: Date | null } | null | undefined): TourPage => ({ ...page, done: (saved?.steps ?? []).filter(isStep), turnedIn: saved?.submittedAt ? formatClassTime(saved.submittedAt) : null });
const SAVED = { versionId: true, status: true, steps: true, submittedAt: true, updatedAt: true } as const;

/** `looking` is a TA or an instructor, who has no work of their own. */
export async function loadTour(db: Db, who: Who & { looking: boolean; now: Date }, week: number): Promise<TourPage> {
  const { tour } = await db.homeworkItem.findUniqueOrThrow({ where: { id: who.itemId }, select: { tour: true } });
  const about = await loadAbout(db as unknown as Tx, who, { tour, week }, who.looking, who.now);
  return pageOf(about, who.looking ? null : await db.submission.findUnique({ where: { itemId_userId: { itemId: who.itemId, userId: who.userId } }, select: SAVED }));
}

const MISSING = { ok: false, status: 404, message: "There's no homework here." } as const;
const WRONG: Partial<Record<StepId, string>> = {
  syllabus: "That's another class. Open the syllabus and pick the week on the line at the top.",
  level: "That's another level. Your advancement page has your level, and what the next one asks for is right below it.",
  people: "That's not how many there are. They're under Who's on the team, and you're one of them.",
  plan: "Those are another sprint's. Your team's page has the weeks at the top, for each sprint.",
  standup: "Not quite. Look for the standup notes on your team's page, or in its help.",
  brainstorm: "Not quite. Open the board and look at the names on the left.",
  recap: "Not quite. Open Sprint recap and look at the order of the teams.",
};

/** The first time everything is done it's turned in, and later that never changes. */
export async function saveStep(db: Db, who: Who, { step, answer }: { step: StepId; answer?: string }, clock: () => Date): Promise<StepResult> {
  const { place, userId, itemId } = who;
  return db.$transaction(async (tx): Promise<StepResult> => {
    await lockFellow(tx, userId);
    const now = clock();
    // They can have left the section since the request came in.
    if ((await tx.sectionMember.count({ where: { AND: [{ sectionId: place.sectionId, userId, role: "FELLOW", user: { status: "ACTIVE" } }, stillHere(place.cohortId)] } })) === 0) return MISSING;
    const out = await loadOut(tx as unknown as Db, place, now, { id: itemId });
    const item = await tx.homeworkItem.findFirst({ where: { AND: [openTo(place, userId, out), { id: itemId, kind: "TOUR" }] }, select: { week: true, tour: true, submissions: { where: { userId }, select: SAVED } } });
    const saved = item?.submissions[0];
    const versionId = saved?.versionId ?? out.get(itemId)?.newest.id;
    if (!item || !versionId) return MISSING;
    const about = await loadAbout(tx, who, item, false, now);
    const { steps: theirs } = about.page;
    const did = (saved?.steps ?? []).filter(isStep);
    // A step can go away when they change teams. When that was the last one, any step turns the tour in.
    if (saved?.status === "SUBMITTED" || (did.includes(step) && !isDone(theirs, did))) return { ok: true, page: pageOf(about, saved) };
    if (!theirs.includes(step)) return { ok: false, status: 409, message: "This step isn't here anymore. Reload the page." };
    const right = about.right[step];
    if (!did.includes(step) && right !== undefined && answer !== right) return { ok: false, status: 422, message: WRONG[step]! };

    const steps = [...new Set([...(saved?.steps ?? []), step])];
    const finished = isDone(theirs, steps.filter(isStep));
    const data = { steps, updatedAt: nextUpdate(saved?.updatedAt, now), ...(finished && { status: "SUBMITTED" as const, submittedAt: now }) };
    const next = await tx.submission.upsert({ where: { itemId_userId: { itemId, userId } }, update: data, create: { itemId, userId, versionId, ...data }, select: SAVED });
    if (finished) await settleExcuse(tx, { userId, itemId });
    return { ok: true, page: pageOf(about, next) };
  });
}
