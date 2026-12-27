// What voice used in the homework: replies that were read out loud, and questions asked out loud. Only counts are
// saved, never the audio or a word of it. They have units of their own, so they're in no sum of tokens. Server only.

import { useSeenOf } from "../admin/scope";
import type { Db } from "../auth/store";
import type { Who } from "../permissions";
import { startOfPeriod, titlesOf } from "./token-use";
import type { Period } from "./tokens";
import { NO_VOICE, type PlatformVoice, type VoiceItem, type VoiceUsed } from "./voice";

/** What the classroom router said about one call. Null or left out is what it didn't say. */
export type VoiceCounts = { kind: "REPLY"; characters?: number | null; credits?: number | null } | { kind: "QUESTION"; seconds?: number | null; estUsd?: number | null };

const known = (value: number | null | undefined) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null);

/** Saves that the interviewer spoke or listened once. `looking` is a TA or an instructor trying it. */
export async function saveVoiceUse(db: Db, { itemId, userId, looking, now = new Date() }: { itemId: string; userId: string; looking: boolean; now?: Date }, counts: VoiceCounts): Promise<void> {
  const characters = counts.kind === "REPLY" ? known(counts.characters) : null;
  const numbers = counts.kind === "REPLY" ? { characters: characters === null ? null : Math.round(characters), credits: known(counts.credits) } : { seconds: known(counts.seconds), estUsd: known(counts.estUsd) };
  await db.voiceUse.create({ data: { itemId, userId, looking, kind: counts.kind, ...numbers, createdAt: now }, select: { id: true } });
}

type Row = { by: number; day: string | null; itemId: string | null; userId: string | null; tries: number } & VoiceUsed;

const SUMS = `
  count(*) FILTER (WHERE kind = 'REPLY')::int AS replies, sum(characters)::float8 AS characters, sum(credits)::float8 AS credits,
  count(*) FILTER (WHERE kind = 'QUESTION')::int AS questions, sum(seconds)::float8 AS seconds, sum("estUsd")::float8 AS "estUsd",
  coalesce(bool_or(CASE WHEN kind = 'REPLY' THEN characters IS NULL OR credits IS NULL ELSE seconds IS NULL OR "estUsd" IS NULL END), false) AS missing,
  count(*) FILTER (WHERE looking)::int AS tries, count(DISTINCT "userId")::int AS people`;

const toUsed = ({ replies, characters, credits, questions, seconds, estUsd, missing, people }: Row): VoiceUsed => ({ replies, characters, credits, questions, seconds, estUsd, missing, people });
const times = ({ replies, questions }: VoiceUsed) => replies + questions;
const mostFirst = <T extends { used: VoiceUsed }>(rows: T[]) => rows.sort((a, b) => times(b.used) - times(a.used));

/** For staff: all of it in the last so many days. Only the people whose use `who` may see have a line of their own. */
export async function loadPlatformVoice(db: Db, who: Who, days: Period, now: Date): Promise<PlatformVoice> {
  // Every value goes in as $1, never into the text.
  const rows = await db.$queryRawUnsafe<Row[]>(
    `
    WITH counted AS (
      SELECT *, to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') AS day
      FROM voice_uses WHERE "createdAt" >= ($1::timestamptz AT TIME ZONE 'UTC') AND "createdAt" <= ($2::timestamptz AT TIME ZONE 'UTC')
    )
    SELECT GROUPING(day, "itemId", "userId")::int AS by, day, "itemId", "userId", ${SUMS}
    FROM counted GROUP BY GROUPING SETS ((day), ("itemId"), ("userId"), ())`,
    startOfPeriod(days, now).toISOString(),
    now.toISOString(),
  );
  const grouped = (by: number) => rows.filter((row) => row.by === by);
  const [all, perItem, everyPerson] = [grouped(0b111)[0], grouped(0b101), grouped(0b110)];
  const seen = await useSeenOf(db, who, everyPerson.map(({ userId }) => userId!), now);
  const people = mostFirst(everyPerson.filter(({ userId }) => seen.has(userId!)).map((row) => ({ userId: row.userId!, used: toUsed(row) }))).slice(0, 10);
  const [titles, users] = await Promise.all([titlesOf(db, perItem.map(({ itemId }) => itemId!)), db.user.findMany({ where: { id: { in: people.map(({ userId }) => userId) } }, select: { id: true, name: true, githubLogin: true } })]);
  return {
    all: all ? toUsed(all) : NO_VOICE,
    tries: all?.tries ?? 0,
    days: grouped(0b011).map((row) => ({ day: row.day!, used: toUsed(row) })).sort((a, b) => b.day.localeCompare(a.day)),
    items: mostFirst(perItem.map((row) => ({ itemId: row.itemId!, week: titles.get(row.itemId!)!.week, title: titles.get(row.itemId!)!.title, used: toUsed(row) }))),
    people: people.map((row) => {
      const user = users.find(({ id }) => id === row.userId);
      return { ...row, name: user?.name.trim() || user?.githubLogin || null };
    }),
  };
}

/** One person's own, for each piece of homework. Null is every semester. Whoever calls it checked who's asking (lib/ai/help-use.ts). */
export async function loadVoiceOf(db: Db, semesterId: string | null, userId: string): Promise<VoiceItem[]> {
  const rows = await db.$queryRawUnsafe<Row[]>(`SELECT "itemId", ${SUMS} FROM voice_uses WHERE "userId" = $1 AND NOT looking AND ($2::text IS NULL OR "itemId" IN (SELECT id FROM homework_items WHERE "semesterId" = $2::text)) GROUP BY "itemId"`, userId, semesterId);
  const titles = await titlesOf(db, rows.map(({ itemId }) => itemId!), userId);
  const place = (row: Row) => titles.get(row.itemId!)!;
  return rows.sort((a, b) => place(a).week - place(b).week || place(a).position - place(b).position).map((row) => ({ itemId: row.itemId!, week: place(row).week, title: place(row).title, used: toUsed(row) }));
}
