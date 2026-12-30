// What the token pages add up, against the local Postgres. In the year 2090, so
// nothing else in the database is in the period. Removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { loadLimitsToday } from "../homework/limits-today";
import { loadHomeworkTokens, loadOwnTokens, loadPlatformTokens, startOfPeriod } from "./token-use";
import { toPeriod } from "./tokens";
import { EVERY_STAFF_ACCESS } from "../permissions";
import { inSemester, twoSemesters } from "../dev-data/test-cohort";

const ADMIN = { roles: ["STAFF" as const], ...EVERY_STAFF_ACCESS };
const RUN = randomUUID().slice(0, 8);
const prisma = createNodeClient(process.env.DATABASE_URL!);
const db = prisma;
const NOW = new Date("2090-03-20T16:00:00Z");
const ids = { cohort: "", other: "", item: "", otherItem: "", ana: "", ben: "", tia: "", team: "" };

beforeAll(async () => {
  for (const name of ["ana", "ben", "tia"] as const) ids[name] = (await prisma.user.create({ data: { name, email: `${name}-${RUN}@example.com` } })).id;
  for (const [cohort, item] of [["cohort", "item"], ["other", "otherItem"]] as const) {
    ids[cohort] = (await prisma.cohort.create({ data: { ...twoSemesters(`${cohort}-${RUN}`), name: `${cohort} ${RUN}` } })).id;
    ids[item] = (await prisma.homeworkItem.create({ data: { ...inSemester(ids[cohort]), slug: `tokens-${RUN}`, week: 3, position: 1, kind: "CODE", sheetHeading: "Tokens", versions: { create: { number: 1, title: `Title of ${item}`, prompt: "", contentHash: RUN, publishedAt: NOW } } } })).id;
  }
  const version = await prisma.homeworkVersion.findFirstOrThrow({ where: { itemId: ids.item } });
  const submission = await prisma.submission.create({ data: { itemId: ids.item, userId: ids.ana, versionId: version.id } });
  const at = (date: string) => new Date(date);
  await prisma.hint.create({ data: { submissionId: submission.id, tier: 1, text: "", source: "HAIKU", workHash: "", tokensIn: 100, tokensOut: 10, createdAt: at("2090-03-20T15:00:00Z") } });
  // Written by an instructor, so it used nothing.
  await prisma.hint.create({ data: { submissionId: submission.id, tier: 2, text: "", source: "WRITTEN", workHash: "", createdAt: at("2090-03-20T15:01:00Z") } });
  const line = { itemId: ids.item, userId: ids.ana, tokensIn: 200, tokensOut: 20, createdAt: at("2090-03-20T15:00:00Z") };
  await prisma.chatMessage.createMany({
    data: [
      // The same hint again, as a line in the chat.
      { ...line, position: 1, kind: "HINT", tokensIn: 100, tokensOut: 10 },
      // 11 PM the day before, in New York.
      { ...line, position: 2, kind: "ANSWER", createdAt: at("2090-03-20T03:00:00Z") },
      { ...line, position: 3, kind: "FEEDBACK" },
      { ...line, userId: ids.tia, position: 1, kind: "ANSWER", looking: true },
      // Before the last seven days.
      { ...line, userId: ids.ben, position: 1, kind: "ANSWER", createdAt: at("2090-03-10T12:00:00Z") },
      { ...line, itemId: ids.otherItem, userId: ids.ben, position: 1, kind: "ANSWER", tokensIn: 5000 },
    ],
  });
  await prisma.drawingAsk.create({ data: { itemId: ids.item, userId: ids.ben, tokensIn: 300, tokensOut: 30, tokensCached: 75, tokensStored: 0, createdAt: NOW } });
  const team = (name: string, cohort: string) => prisma.team.create({ data: { ...inSemester(cohort), track: "WEB_DEV", name, brainstormAsks: { create: [{ tokensIn: 700, tokensOut: 70, createdAt: NOW }, { createdAt: NOW }] } } });
  ids.team = (await team("Owls", ids.cohort)).id;
  await prisma.logRead.create({ data: { itemId: ids.item, userId: ids.ben, tokensIn: 400, tokensOut: 40, createdAt: NOW } });
});

afterAll(async () => {
  await prisma.submission.deleteMany({ where: { itemId: ids.item } });
  await prisma.homeworkItem.deleteMany({ where: { id: { in: [ids.item, ids.otherItem] } } });
  await prisma.cohort.deleteMany({ where: { id: { in: [ids.cohort, ids.other] } } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.ana, ids.ben, ids.tia] } } });
  await prisma.$disconnect();
});

describe("tokens on the whole platform", () => {
  it("counts each request once, for each kind of help", async () => {
    const { all, features } = await loadPlatformTokens(db, ADMIN, 7, NOW);
    expect(Object.fromEntries(features.map(({ feature, used }) => [feature, [used.requests, used.tokensIn, used.tokensOut, used.people]]))).toEqual({
      INTERVIEWER: [2, 5200, 40, 2], LOG: [1, 400, 40, 1], DRAWING: [1, 300, 30, 1], FEEDBACK: [1, 200, 20, 1], TRYING: [1, 200, 20, 1], HINTS: [1, 100, 10, 1], BRAINSTORM: [1, 700, 70, 0],
    });
    expect(all).toEqual({ requests: 8, tokensIn: 7100, tokensOut: 230, tokensCached: 75, tokensStored: 0, cachedOf: 300, people: 3 });
    expect(features[0]!.feature).toBe("INTERVIEWER");
  });

  it("has every day, by the clock in New York", async () => {
    const { days } = await loadPlatformTokens(db, ADMIN, 7, NOW);
    expect(days.map(({ day, used }) => [day, used.requests])).toEqual([["2090-03-14", 0], ["2090-03-15", 0], ["2090-03-16", 0], ["2090-03-17", 0], ["2090-03-18", 0], ["2090-03-19", 1], ["2090-03-20", 7]]);
  });

  it("splits each day and each piece of homework by kind of help", async () => {
    const { days, items } = await loadPlatformTokens(db, ADMIN, 7, NOW);
    expect(days.slice(-3).map(({ features }) => features)).toEqual([{}, { INTERVIEWER: 220 }, { INTERVIEWER: 5020, FEEDBACK: 220, HINTS: 110, DRAWING: 330, LOG: 440, TRYING: 220, BRAINSTORM: 770 }]);
    for (const { used, features } of [...days, ...items]) expect(Object.values(features).reduce((sum, part) => sum + part, 0)).toBe(used.tokensIn + used.tokensOut);
  });

  it("puts whoever and whatever used the most first", async () => {
    const { items, people } = await loadPlatformTokens(db, ADMIN, 30, NOW);
    expect(items.map(({ title, week }) => [title, week])).toEqual([["Title of otherItem", 3], ["Title of item", 3]]);
    expect(people.map(({ name }) => name)).toEqual(["ben", "ana", "tia"]);
  });

  it("has Brainstorm by team and week, and only for the tracks someone looks after", async () => {
    const all = await loadPlatformTokens(db, ADMIN, 7, NOW);
    expect(all.brainstorms).toEqual([{ from: "2090-03-20", teamId: ids.team, team: "Owls", used: expect.objectContaining({ requests: 1, tokensIn: 700, tokensOut: 70 }) }]);
    // Nobody is named for it, and it isn't a piece of homework.
    expect([all.people.length, all.items.length]).toEqual([3, 2]);
    const other = await loadPlatformTokens(db, { roles: ["STAFF"], staffRoles: ["DATA_SCIENCE"], extraPermissions: [] }, 7, NOW);
    expect([other.brainstorms, other.all.requests]).toEqual([[], 8]);
  });

  it("is empty when nothing was used", async () => {
    const { all, features, items, people } = await loadPlatformTokens(db, ADMIN, 7, new Date("2095-01-01T12:00:00Z"));
    expect({ all, features, items, people }).toEqual({ all: { requests: 0, tokensIn: 0, tokensOut: 0, tokensCached: null, tokensStored: null, cachedOf: 0, people: 0 }, features: [], items: [], people: [] });
  });
});

describe("tokens on the homework page", () => {
  it("counts the fellows' own, in this semester only", async () => {
    expect(await loadHomeworkTokens(db, [{ semesterId: inSemester(ids.cohort).semesterId, track: "WEB_DEV" }])).toEqual([
      { itemId: ids.item, week: 3, title: "Title of item", used: { requests: 6, tokensIn: 1400, tokensOut: 140, tokensCached: 75, tokensStored: 0, cachedOf: 300, people: 2 }, features: { INTERVIEWER: 440, FEEDBACK: 220, HINTS: 110, DRAWING: 330, LOG: 440 } },
    ]);
    expect(await loadHomeworkTokens(db, [{ semesterId: inSemester(ids.cohort).semesterId, track: "DATA_SCIENCE" }])).toEqual([]);
    expect(await loadHomeworkTokens(db, [])).toEqual([]);
  });
});

describe("a fellow's own tokens", () => {
  it("are theirs alone", async () => {
    const [ana, ben] = await Promise.all([loadOwnTokens(db, inSemester(ids.cohort).semesterId, ids.ana), loadOwnTokens(db, inSemester(ids.cohort).semesterId, ids.ben)]);
    expect(ana).toMatchObject([{ used: { requests: 3, tokensIn: 500, tokensOut: 50, people: 1 }, features: { INTERVIEWER: 220, FEEDBACK: 220, HINTS: 110 } }]);
    expect(ana[0]!.features).not.toHaveProperty("DRAWING");
    expect(ben).toMatchObject([{ used: { requests: 3, tokensIn: 900, tokensOut: 90, people: 1 }, features: { INTERVIEWER: 220, DRAWING: 330, LOG: 440 } }]);
    // The other cohort is another page, and trying it as a TA isn't doing homework.
    expect(await loadOwnTokens(db, inSemester(ids.other).semesterId, ids.ana)).toEqual([]);
    expect(await loadOwnTokens(db, inSemester(ids.cohort).semesterId, ids.tia)).toEqual([]);
    expect(await loadOwnTokens(db, inSemester(ids.cohort).semesterId, "")).toEqual([]);
  });

  it("don't show the title of a draft", async () => {
    await prisma.homeworkVersion.create({ data: { itemId: ids.item, number: 2, title: "A draft", prompt: "", contentHash: `${RUN}-2` } });
    expect((await loadOwnTokens(db, inSemester(ids.cohort).semesterId, ids.ana))[0]!.title).toBe("Title of item");
    expect((await loadHomeworkTokens(db, [{ semesterId: inSemester(ids.cohort).semesterId, track: "WEB_DEV" }]))[0]!.title).toBe("A draft");
  });
});

describe("today's limits", () => {
  it("count what the limits count, for one fellow", async () => {
    const used = async (userId: string) => Object.fromEntries((await loadLimitsToday(db, userId, NOW)).map(({ name, quota }) => [name, `${quota.used} of ${quota.limit}`]));
    // Replies and hints in the chat aren't messages. Both hints count, also the written one.
    expect(await used(ids.ana)).toEqual({ "Interviewer messages": "0 of 60", Hints: "2 of 12", "Drawings you describe": "0 of 30", "Agent logs": "0 of 5" });
    expect(await used(ids.ben)).toEqual({ "Interviewer messages": "0 of 60", Hints: "0 of 12", "Drawings you describe": "1 of 30", "Agent logs": "1 of 5" });
    await prisma.chatMessage.createMany({ data: [{ itemId: ids.item, userId: ids.ana, position: 20, kind: "MESSAGE", createdAt: NOW }, { itemId: ids.item, userId: ids.tia, position: 20, kind: "MESSAGE", looking: true, createdAt: NOW }] });
    expect((await used(ids.ana))["Interviewer messages"]).toBe("1 of 60");
    // Trying it out as a TA has a limit of its own.
    expect((await used(ids.tia))["Interviewer messages"]).toBe("0 of 60");
  });

  it("go from midnight to midnight in New York, also when the clocks change", async () => {
    const [{ quota }] = (await loadLimitsToday(db, ids.ana, new Date("2027-03-14T16:00:00Z"))) as [Awaited<ReturnType<typeof loadLimitsToday>>[number]];
    expect([quota.start.toISOString(), quota.end.toISOString()]).toEqual(["2027-03-14T05:00:00.000Z", "2027-03-15T04:00:00.000Z"]);
  });
});

describe("the period", () => {
  it("starts at midnight in New York, also when the clocks changed in between", () => {
    expect(startOfPeriod(7, new Date("2027-03-16T16:00:00Z")).toISOString()).toBe("2027-03-10T05:00:00.000Z");
    expect(startOfPeriod(7, new Date("2027-11-10T17:00:00Z")).toISOString()).toBe("2027-11-04T04:00:00.000Z");
  });

  it("is 30 days when the address says something else", () => {
    expect([toPeriod("7"), toPeriod("90"), toPeriod("8"), toPeriod(undefined)]).toEqual([7, 90, 30, 30]);
  });
});
