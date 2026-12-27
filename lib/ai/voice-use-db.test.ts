// What voice used, against the local Postgres. In the year 2091, so nothing else in the database is in the period.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { inSemester, twoSemesters } from "../dev-data/test-cohort";
import { EVERY_STAFF_ACCESS } from "../permissions";
import { loadPlatformTokens } from "./token-use";
import { charactersOf, costOf, creditsOf, minutesOf, NO_VOICE } from "./voice";
import { loadPlatformVoice, loadVoiceOf, saveVoiceUse, type VoiceCounts } from "./voice-use";

const ADMIN = { roles: ["STAFF" as const], ...EVERY_STAFF_ACCESS };
const RUN = randomUUID().slice(0, 8);
const prisma = new PrismaClient({ adapter: createAdapter(process.env.DATABASE_URL!) });
const db = prisma as unknown as Db;
const NOW = new Date("2091-03-20T16:00:00Z");
const ids = { cohort: "", item: "", ana: "", ben: "", tia: "" };
const save = (userId: string, counts: VoiceCounts, { looking = false, now = NOW } = {}) => saveVoiceUse(db, { itemId: ids.item, userId, looking, now }, counts);

beforeAll(async () => {
  for (const name of ["ana", "ben", "tia"] as const) ids[name] = (await prisma.user.create({ data: { name, email: `voice-${name}-${RUN}@example.com` } })).id;
  ids.cohort = (await prisma.cohort.create({ data: { ...twoSemesters(`voice-${RUN}`), name: `voice ${RUN}` } })).id;
  ids.item = (await prisma.homeworkItem.create({ data: { ...inSemester(ids.cohort), slug: `voice-${RUN}`, week: 3, position: 1, kind: "CODE", sheetHeading: "Voice", versions: { create: { number: 1, title: "Out loud", prompt: "", contentHash: RUN, publishedAt: NOW } } } })).id;
  await prisma.section.create({ data: { ...inSemester(ids.cohort), name: "Friday", slug: `voice-${RUN}` } });
  await save(ids.ana, { kind: "REPLY", characters: 200, credits: 100 });
  await save(ids.ana, { kind: "QUESTION", seconds: 30, estUsd: 0.02 });
  // 11 PM the day before, in New York. The router said nothing about the cost.
  await save(ids.ana, { kind: "QUESTION", seconds: 60 }, { now: new Date("2091-03-20T03:00:00Z") });
  await save(ids.ben, { kind: "REPLY", characters: 50, credits: Number.NaN });
  await save(ids.tia, { kind: "REPLY", characters: 10, credits: 5 }, { looking: true });
  // Before the last seven days.
  await save(ids.ben, { kind: "REPLY", characters: 9999, credits: 9999 }, { now: new Date("2091-03-01T12:00:00Z") });
});
afterAll(async () => {
  await prisma.homeworkItem.deleteMany({ where: { id: ids.item } });
  await prisma.cohort.deleteMany({ where: { id: ids.cohort } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.ana, ids.ben, ids.tia] } } });
  await prisma.$disconnect();
});

it("saves counts and nothing else, and nothing for a number that isn't one", async () => {
  const rows = await prisma.voiceUse.findMany({ where: { userId: ids.ben }, orderBy: { characters: "asc" } });
  expect(rows[0]).toEqual({ id: rows[0]!.id, itemId: ids.item, userId: ids.ben, kind: "REPLY", looking: false, characters: 50, credits: null, seconds: null, estUsd: null, createdAt: NOW });
});

describe("on the whole platform", () => {
  it("adds up what was reported, and says that something wasn't", async () => {
    const { all, tries } = await loadPlatformVoice(db, ADMIN, 7, NOW);
    expect(all).toEqual({ replies: 3, characters: 260, credits: 105, questions: 2, seconds: 90, estUsd: 0.02, missing: true, people: 3 });
    expect(tries).toBe(1);
  });
  it("splits it by the day in New York, by homework and by person", async () => {
    const { days, items, people } = await loadPlatformVoice(db, ADMIN, 7, NOW);
    expect(days.map(({ day, used }) => [day, used.replies, used.questions])).toEqual([["2091-03-20", 3, 1], ["2091-03-19", 0, 1]]);
    expect(items).toMatchObject([{ itemId: ids.item, week: 3, title: "Out loud", used: { replies: 3, questions: 2 } }]);
    expect(people.map(({ name, used }) => [name, used.replies, used.questions])).toEqual([["ana", 1, 2], ["ben", 1, 0], ["tia", 1, 0]]);
  });
  it("has nobody's line for someone who looks after nobody", async () => {
    expect(await loadPlatformVoice(db, { roles: ["STAFF"], staffRoles: [], extraPermissions: [] }, 7, NOW)).toMatchObject({ all: { people: 3 }, people: [] });
  });
  it("is empty without any, and is in no sum of tokens", async () => {
    expect(await loadPlatformVoice(db, ADMIN, 7, new Date("2096-01-01T12:00:00Z"))).toEqual({ all: NO_VOICE, tries: 0, days: [], items: [], people: [] });
    expect((await loadPlatformTokens(db, ADMIN, 7, NOW)).all.requests).toBe(0);
  });
});

it("gives one person only their own, without what a TA tried", async () => {
  const { semesterId } = inSemester(ids.cohort);
  expect(await loadVoiceOf(db, semesterId, ids.ana)).toEqual([{ itemId: ids.item, week: 3, title: "Out loud", used: { replies: 1, characters: 200, credits: 100, questions: 2, seconds: 90, estUsd: 0.02, missing: true, people: 1 } }]);
  expect(await loadVoiceOf(db, null, ids.ben)).toMatchObject([{ used: { replies: 2 } }]);
  expect(await loadVoiceOf(db, semesterId, ids.tia)).toEqual([]);
  expect(await loadVoiceOf(db, inSemester(ids.cohort, "FALL").semesterId, ids.ana)).toEqual([]);
});

it("never says 0 for what wasn't reported", () => {
  const all = { ...NO_VOICE, replies: 2, questions: 2 };
  for (const words of [charactersOf, creditsOf, minutesOf, costOf]) expect(words(all)).toBe("Not reported");
  expect([charactersOf(NO_VOICE), minutesOf(NO_VOICE), costOf(NO_VOICE)]).toEqual(["0", "0", "$0.00"]);
  expect([minutesOf({ ...all, seconds: 2 }), minutesOf({ ...all, seconds: 90 }), costOf({ ...all, estUsd: 0.004 }), costOf({ ...all, estUsd: 1.5 })]).toEqual(["less than 0.1", "1.5", "less than $0.01", "$1.50"]);
});
