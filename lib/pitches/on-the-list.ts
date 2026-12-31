// What's on a section's voting list now: the instructor's lines, and the pitches of the fellows who are in the section.
// Interview prep is on every list. Nothing stores what's on it. So a pitch goes along when its writer moves, and comes back when a drop is undone.

import type { Prisma } from "../../generated/prisma/client";
import type { Db, Tx } from "../auth/store";
import { notDroppedFrom } from "../cohorts/dropped";
import type { HomeworkPlace } from "../homework/access";
import { itemsOf, loadOut, type OutItem } from "../homework/out";
import { dueAt } from "../homework/weeks";
import { NO_NAME } from "../profiles/name";
import { datesOf, fromColumns, isTheirProject, pickIsGone, PREP, type Credit, type Dates, type Line, type OwnPitch, type Picked, type PitchToRead } from "./rules";

export type Reads = Db | Tx;
export type SectionPlace = Pick<HomeworkPlace, "sectionId" | "cohortId" | "semesterId" | "track">;

/** One change at a time in a section, so nobody votes for a line while it's being deleted. Always before the lock on a fellow. */
export const lockSection = (tx: Pick<Tx, "$executeRaw">, id: string) => tx.$executeRaw`SELECT 1 FROM "sections" WHERE "id" = ${id} FOR NO KEY UPDATE`;

export const PITCH = { id: true, title: true, problem: true, audience: true, canDo: true, solo: true, lookingFor: true, updatedAt: true } satisfies Prisma.ProjectPitchSelect;

/** What decides whether a pitch is its writer's project (isTheirProject). */
export const OWN_PITCH = { credit: true, offAt: true } satisfies Prisma.ProjectPitchSelect;
export const toOwnPitch = (row: { credit: Credit | null; offAt: Date | null } | null | undefined): OwnPitch | null => (row ? { credit: row.credit, off: row.offAt !== null } : null);

/** What someone ranked, the best one first. */
export const RANKS = { orderBy: { place: "asc" }, select: { pitchId: true, choiceId: true, prep: true } } satisfies Prisma.ProjectVote$ranksArgs;
export const toPicks = (ranks: readonly { pitchId: string | null; choiceId: string | null; prep: boolean }[]) => ranks.map(({ pitchId, choiceId, prep }) => fromColumns(pitchId, choiceId, prep));

/** Whose pitch counts in this section. */
export const pitchesHere = ({ sectionId, cohortId }: Pick<SectionPlace, "sectionId" | "cohortId">) =>
  ({ status: "ACTIVE", sectionMemberships: { some: { sectionId, role: "FELLOW" } }, ...notDroppedFrom(cohortId) }) satisfies Prisma.UserWhereInput;

type PitchHere = PitchToRead & { userId: string; updatedAt: Date };
const WRITTEN = { ...PITCH, userId: true, user: { select: { name: true } } } satisfies Prisma.ProjectPitchSelect;
const named = <Row extends { user: { name: string } }>({ user, ...pitch }: Row) => ({ ...pitch, by: user.name.trim() || NO_NAME });

/**
 * Every pitch of this section, also one that an instructor took off the list. Only for whoever looks after the section. It's one
 * read, so a pitch that goes off or comes back right then is in it once.
 */
export async function allPitches(db: Reads, place: SectionPlace, itemId: string): Promise<(PitchHere & { off: boolean })[]> {
  const rows = await (db as Db).projectPitch.findMany({ where: { itemId, live: true, user: pitchesHere(place) }, select: { ...WRITTEN, offAt: true } });
  return rows.map(({ offAt, ...pitch }) => ({ ...named(pitch), off: offAt !== null }));
}

/** The pitches and the lines someone in this section can pick from, the pitches by their title. */
export async function onTheList(db: Reads, place: SectionPlace, itemId: string): Promise<{ pitches: PitchHere[]; lines: Line[]; prepAbout: string }> {
  const rows = await (db as Db).projectPitch.findMany({ where: { itemId, live: true, offAt: null, user: pitchesHere(place) }, orderBy: [{ title: "asc" }, { id: "asc" }], select: WRITTEN });
  const lines = await (db as Db).projectChoice.findMany({ where: { sectionId: place.sectionId, hiddenAt: null }, orderBy: [{ position: "asc" }, { id: "asc" }], select: { id: true, title: true, about: true } });
  const { prepAbout } = await (db as Db).section.findUniqueOrThrow({ where: { id: place.sectionId }, select: { prepAbout: true } });
  return { prepAbout: prepAbout ?? PREP.about, pitches: rows.map(named), lines };
}

export const picksOf = ({ pitches, lines }: { pitches: { id: string }[]; lines: { id: string }[] }): Picked[] => [...pitches.map(({ id }) => `pitch:${id}` as const), ...lines.map(({ id }) => `choice:${id}` as const), PREP.key];

/** Whether they have a team in this semester and track. */
export const isOnTeam = async (db: Reads, { semesterId, track }: SectionPlace, userId: string) => (await (db as Db).teamMember.count({ where: { userId, leftAt: null, team: { semesterId, track } } })) > 0;

/** Whether this fellow has to pick again, because something they ranked isn't on their list anymore. */
export async function hasToPickAgain(db: Db, place: SectionPlace, userId: string, itemId: string): Promise<boolean> {
  const own = toOwnPitch(await db.projectPitch.findFirst({ where: { itemId, userId, live: true }, select: OWN_PITCH }));
  if (isTheirProject(own)) return false;
  // Whoever is on a team has a place already.
  if (await isOnTeam(db, place, userId)) return false;
  const vote = await db.projectVote.findUnique({ where: { itemId_userId: { itemId, userId } }, select: { ranks: RANKS } });
  // Without a ranking, it's only for whoever had a project of their own until an instructor took it off the list.
  if (!vote) return own?.credit === "YES";
  return pickIsGone(toPicks(vote.ranks), picksOf(await onTheList(db, place, itemId)));
}

/** The project homework of a section, also before it's out. A track has one in a semester. */
export async function pitchItemOf(db: Reads, place: SectionPlace, now: Date): Promise<{ id: string; week: number; slug: string; title: string; out: OutItem | null } | null> {
  const item = await (db as Db).homeworkItem.findFirst({ where: { ...itemsOf(place), kind: "PITCH" }, orderBy: [{ week: "asc" }, { position: "asc" }], select: { id: true, week: true, slug: true, versions: { orderBy: { number: "desc" }, take: 1, select: { title: true } } } });
  if (!item) return null;
  const { versions, ...rest } = item;
  const out = (await loadOut(db as Db, place, now, { id: item.id })).get(item.id) ?? null;
  return { ...rest, title: out?.newest.title ?? versions[0]?.title ?? "Project pitches", out };
}

export async function loadDates(db: Reads, sectionId: string, { id, week }: { id: string; week: number }): Promise<{ dates: Dates; set: boolean }> {
  const row = await (db as Db).projectDates.findUnique({ where: { itemId_sectionId: { itemId: id, sectionId } }, select: { pitchesDueAt: true, votesDueAt: true } });
  const classes = row ? [] : await (db as Db).classSession.findMany({ where: { sectionId }, select: { week: true, startsAt: true } });
  return { dates: datesOf(row, dueAt(classes, week)), set: row !== null };
}
