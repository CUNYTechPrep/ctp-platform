// What the help from Claude used, in tokens. The numbers were saved with each
// reply. What anyone wrote isn't in the database, and nothing here says what
// a request was about.

import { titlesFor } from "../homework/out";
import type { Db } from "../auth/store";
import { useSeenOf } from "../admin/scope";
import { can, fellowsOf, TRACKS, type TrackName, type Who } from "../permissions";
import { startOfDayInNewYork } from "../homework/weeks";
import { total, type HomeworkTokens, type PerFeature, type Period, type PlatformTokens, type TokenFeature, type Used } from "./tokens";

const DAY = 24 * 60 * 60 * 1000;
/** Midnight in New York, so many days ago that today is the last of them. */
export const startOfPeriod = (days: number, now: Date) => startOfDayInNewYork(new Date(startOfDayInNewYork(now).getTime() + DAY / 2 - (days - 1) * DAY));

type Row = { by: number; day: string | null; feature: TokenFeature | null; itemId: string | null; userId: string | null } & Used;

// Fixed text, put together below. Every value goes in as $1, never into the text.
//
// A hint from the interviewer is saved as a hint and as a line in the chat, with
// the same tokens. It's counted once, with the hints.
const USED = `
  SELECT 'HINTS' AS feature, s."itemId", s."userId", h."createdAt", h."tokensIn", h."tokensOut", h."tokensCached", h."tokensStored" FROM hints h JOIN submissions s ON s.id = h."submissionId"
  UNION ALL
  SELECT CASE WHEN looking THEN 'TRYING' WHEN kind = 'FEEDBACK' THEN 'FEEDBACK' ELSE 'INTERVIEWER' END, "itemId", "userId", "createdAt", "tokensIn", "tokensOut", "tokensCached", "tokensStored" FROM chat_messages WHERE kind <> 'HINT'
  UNION ALL
  SELECT 'DRAWING', "itemId", "userId", "createdAt", "tokensIn", "tokensOut", "tokensCached", "tokensStored" FROM drawing_asks
  UNION ALL
  SELECT 'LOG', "itemId", "userId", "createdAt", "tokensIn", "tokensOut", "tokensCached", "tokensStored" FROM log_reads
  UNION ALL
  SELECT 'BRAINSTORM', NULL, NULL, "createdAt", "tokensIn", "tokensOut", "tokensCached", "tokensStored" FROM brainstorm_asks`;

const SUMS = `count(*)::int AS requests, sum("tokensIn")::float8 AS "tokensIn", sum("tokensOut")::float8 AS "tokensOut", sum("tokensCached")::float8 AS "tokensCached", sum("tokensStored")::float8 AS "tokensStored", coalesce(sum("tokensIn") FILTER (WHERE "tokensCached" IS NOT NULL), 0)::float8 AS "cachedOf", count(DISTINCT "userId")::int AS people`;

const toUsed = ({ requests, tokensIn, tokensOut, tokensCached, tokensStored, cachedOf, people }: Used): Used => ({ requests, tokensIn, tokensOut, tokensCached, tokensStored, cachedOf, people });
const mostFirst = <T extends { used: Used }>(rows: T[]) => rows.sort((a, b) => total(b.used) - total(a.used));

/** With `userId`, only what's out for that person, so a fellow never sees the title of a draft. */
export async function titlesOf(db: Db, ids: string[], userId: string | null = null) {
  const items = await db.homeworkItem.findMany({ where: { id: { in: ids } }, select: { id: true, week: true, position: true, versions: { orderBy: { number: "desc" }, take: 1, select: { title: true } } } });
  const shown = userId === null ? null : await titlesFor(db, userId, ids, new Date());
  return new Map(items.map(({ id, week, position, versions }) => [id, { week, position, title: (shown ? shown(id) : versions[0]?.title) ?? "Untitled" }]));
}

const NOTHING: Used = { requests: 0, tokensIn: 0, tokensOut: 0, tokensCached: null, tokensStored: null, cachedOf: 0, people: 0 };
const NEW_YORK_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

async function loadBrainstorms(db: Db, who: Who, since: Date, now: Date): Promise<PlatformTokens["brainstorms"]> {
  const tracks = TRACKS.filter((track) => can(who, "use.everyone") || can(who, fellowsOf(track)));
  const rows = await db.$queryRawUnsafe<({ from: string; teamId: string; team: string } & Used)[]>(`
    SELECT to_char(date_trunc('week', a."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/New_York'), 'YYYY-MM-DD') AS "from", t.id AS "teamId", t.name AS team, count(*)::int AS requests, sum(a."tokensIn")::float8 AS "tokensIn", sum(a."tokensOut")::float8 AS "tokensOut", sum(a."tokensCached")::float8 AS "tokensCached", sum(a."tokensStored")::float8 AS "tokensStored", coalesce(sum(a."tokensIn") FILTER (WHERE a."tokensCached" IS NOT NULL), 0)::float8 AS "cachedOf", 0 AS people
    FROM brainstorm_asks a JOIN teams t ON t.id = a."teamId"
    WHERE a."tokensIn" + a."tokensOut" > 0 AND a."createdAt" >= ($1::timestamptz AT TIME ZONE 'UTC') AND a."createdAt" <= ($2::timestamptz AT TIME ZONE 'UTC') AND t.track::text = ANY($3::text[])
    GROUP BY 1, 2, 3 ORDER BY 1 DESC, sum(a."tokensIn" + a."tokensOut") DESC, 3`, since.toISOString(), now.toISOString(), tracks);
  return rows.map(({ from, teamId, team, ...used }) => ({ from, teamId, team, used: toUsed(used) }));
}

/** For staff: everything the platform asked Claude for in the last so many days. Only the people whose use `who` may see have a line of their own. */
export async function loadPlatformTokens(db: Db, who: Who, days: Period, now: Date): Promise<PlatformTokens> {
  const since = startOfPeriod(days, now);
  // GROUPING says which of the four a row was not grouped by, one bit each.
  const rows = await db.$queryRawUnsafe<Row[]>(`
    WITH used AS (${USED}), counted AS (
      SELECT *, to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') AS day
      FROM used WHERE "tokensIn" + "tokensOut" > 0 AND "createdAt" >= ($1::timestamptz AT TIME ZONE 'UTC') AND "createdAt" <= ($2::timestamptz AT TIME ZONE 'UTC')
    )
    SELECT GROUPING(day, feature, "itemId", "userId")::int AS by, day, feature, "itemId", "userId", ${SUMS}
    FROM counted GROUP BY GROUPING SETS ((day), (day, feature), (feature), ("itemId"), ("itemId", feature), ("userId"), ())`, since.toISOString(), now.toISOString());
  const grouped = (by: number) => rows.filter((row) => row.by === by);
  const perFeature = (parts: Row[]): PerFeature => Object.fromEntries(parts.map((part) => [part.feature!, total(part)]));
  const [dayParts, itemParts] = [grouped(0b0011), grouped(0b1001)];
  // Brainstorm isn't about a piece of homework, and it isn't saved who asked.
  const perItem = grouped(0b1101).filter(({ itemId }) => itemId !== null);
  const everyPerson = grouped(0b1110).filter(({ userId }) => userId !== null);
  const seen = await useSeenOf(db, who, everyPerson.map(({ userId }) => userId!), now);
  const perPerson = mostFirst(everyPerson.filter(({ userId }) => seen.has(userId!)).map((row) => ({ userId: row.userId!, used: toUsed(row) }))).slice(0, 10);
  const [brainstorms, titles, users] = await Promise.all([loadBrainstorms(db, who, since, now), titlesOf(db, perItem.map(({ itemId }) => itemId!)), db.user.findMany({ where: { id: { in: perPerson.map(({ userId }) => userId) } }, select: { id: true, name: true, githubLogin: true } })]);
  const everyDay = Array.from({ length: days }, (_, index) => NEW_YORK_DAY.format(new Date(since.getTime() + DAY / 2 + index * DAY)));
  const perDay = new Map(grouped(0b0111).map((row) => [row.day, toUsed(row)]));
  const all = grouped(0b1111)[0];
  return {
    all: all && all.requests > 0 ? toUsed(all) : NOTHING,
    days: everyDay.map((day) => ({ day, used: perDay.get(day) ?? NOTHING, features: perFeature(dayParts.filter((part) => part.day === day)) })),
    features: mostFirst(grouped(0b1011).map((row) => ({ feature: row.feature!, used: toUsed(row) }))),
    items: mostFirst(perItem.map((row) => ({ itemId: row.itemId!, week: titles.get(row.itemId!)!.week, title: titles.get(row.itemId!)!.title, used: toUsed(row), features: perFeature(itemParts.filter(({ itemId }) => itemId === row.itemId)) }))),
    brainstorms,
    people: perPerson.map((row) => {
      const user = users.find(({ id }) => id === row.userId);
      return { ...row, name: user?.name.trim() || user?.githubLogin || null };
    }),
  };
}

/** For instructors: what fellows used on each piece of homework they publish, in the order of the homework. */
export const loadHomeworkTokens = (db: Db, publishes: readonly { semesterId: string; track: TrackName }[]) => countHomework(db, publishes, null);

/** For a fellow: only what they used themselves. `userId` has to be the one who's signed in. */
export const loadOwnTokens = (db: Db, semesterId: string, userId: string) => countHomework(db, [{ semesterId }], userId);

/** For staff, on a closed account: what that person used on homework, in every cohort. */
export const loadAllTokensOf = (db: Db, userId: string) => countHomework(db, null, userId);

/** `where` is null for all homework. Without a track it's the semester's of both. */
async function countHomework(db: Db, where: readonly { semesterId: string; track?: TrackName }[] | null, userId: string | null): Promise<HomeworkTokens[]> {
  const rows = await db.$queryRawUnsafe<Row[]>(`
    WITH used AS (${USED}), counted AS (
      SELECT used.* FROM used JOIN homework_items i ON i.id = used."itemId"
      WHERE "tokensIn" + "tokensOut" > 0 AND feature <> 'TRYING' AND ($1::text[] IS NULL OR i."semesterId" = ANY($1::text[]) OR i."semesterId" || ' ' || i.track::text = ANY($1::text[])) AND ($2::text IS NULL OR used."userId" = $2::text)
    )
    SELECT GROUPING(feature)::int AS by, feature, "itemId", ${SUMS}
    FROM counted GROUP BY GROUPING SETS (("itemId"), ("itemId", feature))`, where?.map(({ semesterId, track }) => (track ? `${semesterId} ${track}` : semesterId)) ?? null, userId);
  const items = rows.filter(({ by }) => by === 1);
  const titles = await titlesOf(db, items.map(({ itemId }) => itemId!), userId);
  const place = ({ itemId }: Row) => titles.get(itemId!)!;
  return items
    .sort((a, b) => place(a).week - place(b).week || place(a).position - place(b).position)
    .map((row) => ({
      itemId: row.itemId!,
      week: place(row).week,
      title: place(row).title,
      used: toUsed(row),
      features: Object.fromEntries(rows.filter(({ by, itemId }) => by === 0 && itemId === row.itemId).map((part) => [part.feature!, total(part)])),
    }));
}
