import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Db } from "../auth/store";
import { DATASETS, readCounts } from "../observability/read-counts";
import { readProblemCounts } from "../observability/read-problems";
import { sampleCounts } from "../observability/sample";
import { searchFor } from "./cloudflare-logs";
import { byDay, list, most, number, slowestFirst, speeds, time } from "./feature";
import { FEATURES } from "./features";
import { GENERAL } from "./general";
import { daysUntil, openSources } from "./read";
import { forgetAnswers } from "./keep";
import { load, loadCards } from "./run";

const NOW = new Date("2027-03-16T12:00:00Z");
const TOKEN = "made-up-token";
const DEPLOYED = { WORKER_NAME: "ctp-platform-staging", CLOUDFLARE_ANALYTICS_ACCOUNT_ID: "0".repeat(32), CLOUDFLARE_ANALYTICS_TOKEN: TOKEN };
const db = { $queryRaw: async () => [{ day: "2027-03-15", name: "core.profile.updated", count: 3 }] } as unknown as Db;
const log = vi.spyOn(console, "error").mockImplementation(() => {});
afterEach(() => {
  log.mockClear();
  forgetAnswers();
});

const answers = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => Response.json(body, { status }));
const problemsAnswer = (aggregates: unknown[]) => ({ success: true, errors: [], messages: [], result: { calculations: [{ calculation: "count", aggregates, series: [] }] } });

describe("reading the counts", () => {
  it("asks for the dataset of its own Worker, and keeps the token in the header", async () => {
    const fetcher = vi.fn<typeof fetch>(async (_url, init) =>
      Response.json({ data: String(init?.body).includes("measure") ? [{ route: "/me", measure: "mainContent", total: "9", middle: 610, slow: 1900.5 }] : String(init?.body).includes("quantile") ? [{ route: "/me", kind: "page", total: "12", middle: 80.5, slow: 300 }] : [{ day: "2027-03-15", route: "/me", kind: "page", result: "ok", total: "12" }] }),
    );
    expect(await readCounts(DEPLOYED, 7, fetcher)).toEqual({
      state: "ok",
      uses: [{ day: "2027-03-15", route: "/me", kind: "page", result: "ok", count: 12 }],
      speeds: [{ route: "/me", kind: "page", count: 12, middle: 80.5, slow: 300 }],
      browser: [{ route: "/me", kind: "page", measure: "mainContent", count: 9, middle: 610, slow: 1900.5 }],
    });
    // Each number is from one kind of row. Flags and browsers don't count as pages that opened.
    expect(fetcher.mock.calls.map(([, init]) => /blob2 (?:IN \(.*?\)|= '\w+')/.exec(String(init?.body))?.[0])).toEqual(["blob2 IN ('page', 'action')", "blob2 IN ('page', 'action')", "blob2 = 'browser'"]);
    for (const [url, init] of fetcher.mock.calls) {
      expect(String(url)).toBe(`https://api.cloudflare.com/client/v4/accounts/${"0".repeat(32)}/analytics_engine/sql`);
      expect(String(url) + String(init?.body)).not.toContain(TOKEN);
      expect(String(init?.body)).toContain("FROM ctp_usage_staging WHERE");
      expect(String(init?.body)).toContain("INTERVAL '6' DAY");
      expect(init?.redirect).toBe("manual");
    }
  });

  it("knows the dataset of every deployed Worker", () => {
    const { env } = JSON.parse(readFileSync("wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, "")) as { env: Record<string, { name: string; vars: { WORKER_NAME: string }; analytics_engine_datasets: { dataset: string }[] }> };
    expect(Object.fromEntries(Object.values(env).map(({ vars, analytics_engine_datasets: [first] }) => [vars.WORKER_NAME, first!.dataset]))).toEqual(DATASETS);
    for (const { name, vars } of Object.values(env)) expect(vars.WORKER_NAME).toBe(name);
  });

  it("is off without its settings, and says when Cloudflare refuses or answers with something else", async () => {
    const never = answers({});
    for (const missing of Object.keys(DEPLOYED)) expect(await readCounts({ ...DEPLOYED, [missing]: "" }, 7, never)).toEqual({ state: "off" });
    expect(await readCounts({ ...DEPLOYED, WORKER_NAME: "another" }, 7, never)).toEqual({ state: "off" });
    expect(never).not.toHaveBeenCalled();
    expect(await readCounts(DEPLOYED, 7, answers({ errors: [TOKEN] }, 403))).toEqual({ state: "unavailable" });
    expect(await readCounts(DEPLOYED, 7, answers({ data: [{ day: "soon" }] }))).toEqual({ state: "unavailable" });
    expect(JSON.stringify(log.mock.calls)).not.toContain(TOKEN);
  });
});

describe("reading the problems", () => {
  it("only lets our own names through, the most frequent first", async () => {
    const group = (value: string) => [{ key: "problem", value }];
    const fetcher = answers(problemsAnswer([{ count: 2, groups: group("app.error.uncaught") }, { count: 9, groups: group("ana@example.com") }, { count: 5, groups: group("router.chat.no_answer") }]));
    const read = await readProblemCounts(DEPLOYED, NOW, fetcher);
    expect(read).toMatchObject({ state: "ok", problems: [{ problem: "router.chat.no_answer", count: 5 }, { problem: "app.error.uncaught", count: 2 }] });
    const sent = JSON.parse(String(fetcher.mock.calls[0]![1]?.body)) as { timeframe: { from: number; to: number }; parameters: { filters: { value?: string }[] } };
    expect(sent.timeframe.to - sent.timeframe.from).toBe(7 * 86_400_000);
    expect(sent.parameters.filters[0]!.value).toBe("ctp-platform-staging");
  });

  it("has no problems when there are none, and says when there's no answer", async () => {
    expect(await readProblemCounts(DEPLOYED, NOW, answers(problemsAnswer([])))).toEqual({ state: "ok", problems: [] });
    expect(await readProblemCounts(DEPLOYED, NOW, answers({ success: false, result: null }))).toEqual({ state: "unavailable" });
  });
});

describe("what a card gets", () => {
  it("is made up on your own computer, and says so", async () => {
    const never = answers({});
    const sources = openSources(db, {}, 7, NOW, never);
    expect(await load(sources, async (read) => (await read.uses()).length > 0)).toEqual({ state: "ok", value: true, sample: true });
    expect(await load(sources, async (read) => (await read.problems()).length > 0)).toEqual({ state: "ok", value: true, sample: true });
    // The events are really there.
    expect(await load(sources, async (read) => (await read.events("core."))[0]!.count)).toEqual({ state: "ok", value: 3, sample: false });
    expect(never).not.toHaveBeenCalled();
  });

  it("is never made up on a deployed site", async () => {
    const sources = openSources(db, { WORKER_NAME: "ctp-platform" }, 7, NOW, answers({}));
    expect(await load(sources, (read) => read.uses())).toEqual({ state: "off" });
    expect(await load(sources, (read) => read.problems())).toEqual({ state: "off" });
    const refused = openSources(db, DEPLOYED, 7, NOW, answers({}, 500));
    expect(await load(refused, (read) => read.speeds())).toEqual({ state: "unavailable" });
  });

  it("asks Cloudflare once, however many cards there are", async () => {
    const fetcher = answers({ data: [] });
    const sources = openSources(db, DEPLOYED, 7, NOW, fetcher);
    await Promise.all([load(sources, (read) => read.uses()), load(sources, (read) => read.speeds()), load(sources, (read) => read.uses("/me")), load(sources, (read) => read.browserSpeeds("response"))]);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("is only what's under its own address", async () => {
    const result = await load(openSources(db, {}, 7, NOW), async (read) => [...new Set((await read.uses("/homework")).map(({ route }) => route))]);
    expect(result).toMatchObject({ value: ["/homework", "/homework/week/[week]/[slug]", "/homework/review"] });
  });

  it("has one thing that the browser measured at a time", async () => {
    const sources = openSources(db, {}, 7, NOW);
    const first = await load(sources, async (read) => (await read.browserSpeeds("firstContent", "/people")).map(({ route, middle }) => [route, middle]));
    expect(first).toEqual({ state: "ok", sample: true, value: [["/people", 400], ["/people/[id]", 360]] });
  });
});

describe("a card that goes wrong", () => {
  it("leaves the others alone, and is in the log without what it said", async () => {
    const cards = await loadCards(openSources(db, {}, 7, NOW), [
      { title: "Throws at once", load: () => { throw new Error("ana@example.com"); } },
      { title: "Fails", load: async () => Promise.reject(new Error("no table")) },
      { title: "Fine", load: async () => number(3) },
    ]);
    expect(cards.map(({ result }) => result.state)).toEqual(["failed", "failed", "ok"]);
    expect(JSON.stringify(log.mock.calls)).toContain("dashboard.card.failed");
    expect(JSON.stringify(log.mock.calls)).not.toContain("ana@example.com");
  });

  it("doesn't hold up the page", async () => {
    expect(await load(openSources(db, {}, 7, NOW), () => new Promise(() => {}), 10)).toEqual({ state: "slow" });
  });
});

describe("what a card shows", () => {
  const rows = ["a", "b", "c", "d", "e", "f", "g"].map((name, index) => ({ day: "2027-03-15", name, count: 10 - index }));
  const read = { allDays: daysUntil(7, NOW) };

  it("has every day, also the ones with nothing", () => {
    expect(read.allDays).toEqual(["2027-03-10", "2027-03-11", "2027-03-12", "2027-03-13", "2027-03-14", "2027-03-15", "2027-03-16"]);
    expect(byDay(read, rows.slice(0, 2), ({ name }) => name).days.filter(({ values }) => Object.keys(values).length > 0)).toEqual([{ day: "2027-03-15", values: { a: 10, b: 9 } }]);
  });

  it("puts what doesn't fit in a graph together", () => {
    const { parts, days } = byDay(read, rows, ({ name }) => name);
    expect(parts.map(({ name }) => name)).toEqual(["a", "b", "c", "d", "e", "Everything else"]);
    expect(days[5]!.values["Everything else"]).toBe(9);
  });

  it("keeps the order it's given, so a color stays the same", () => {
    expect(byDay(read, rows.slice(1, 2), ({ name }) => name, ["a", "b"]).parts.map(({ id }) => id)).toEqual(["a", "b"]);
  });

  it("writes numbers and times for people", () => {
    expect(most([{ name: "x", count: 1 }, { name: "y", count: 5 }, { name: "x", count: 9 }], ({ name }) => name)).toEqual([{ name: "x", count: 10 }, { name: "y", count: 5 }]);
    expect(list([{ name: "x", count: 1234 }])).toMatchObject({ rows: [{ value: "1,234" }] });
    expect([time(340), time(999), time(1234)]).toEqual(["340 ms", "1.0 s", "1.2 s"]);
  });
});

describe("every card there is", () => {
  it("has a name of its own, and an address that works", () => {
    const names = FEATURES.map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
    for (const { slug, cards, view } of FEATURES) {
      expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(Boolean(cards?.length || view), `${slug} has cards or a view`).toBe(true);
    }
    for (const { cards } of [...GENERAL, ...FEATURES.map(({ cards = [] }) => ({ cards }))]) expect(new Set(cards.map(({ title }) => title)).size).toBe(cards.length);
  });

  it("loads with the sample data", async () => {
    const sources = openSources(db, {}, 7, NOW);
    for (const { cards = [] } of [...GENERAL, ...FEATURES]) for (const { title, result } of await loadCards(sources, cards)) expect(result.state, title).toBe("ok");
    for (const { slug, view } of FEATURES) if (view) expect((await load(sources, view)).state, slug).toBe("ok");
  });
});

it("has the same sample numbers each time for the same days", () => {
  expect(sampleCounts(daysUntil(7, NOW))).toEqual(sampleCounts(daysUntil(7, NOW)));
});

it("keeps /platform/flags for the feature flags", () => {
  expect(FEATURES.map(({ slug }) => slug)).not.toContain("flags");
  expect(FEATURES.map(({ slug }) => slug)).not.toContain("experiments");
});

describe("the way to Cloudflare's logs", () => {
  it("looks for one page or problem, in one Worker", () => {
    expect(searchFor("ctp-platform", { route: "/people/[id]" })).toBe('$metadata.service = "ctp-platform" AND route = "/people/[id]"');
    expect(searchFor("ctp-platform-staging", { problem: "router.chat.no_answer" })).toBe('$metadata.service = "ctp-platform-staging" AND problem = "router.chat.no_answer"');
  });

  it("leaves out a page that few people opened, and has the slowest one first", () => {
    const page = { kind: "page" as const, middle: 80 };
    expect(slowestFirst([{ ...page, route: "/me", count: 10, slow: 300 }, { ...page, route: "/people", count: 9, slow: 9000 }, { ...page, route: "/homework", count: 50, slow: 700 }]).map(({ route }) => route)).toEqual(["/homework", "/me"]);
  });

  it("says which times they are, and links each one", () => {
    const page = { route: "/me", kind: "page" as const, count: 12, middle: 80.5, slow: 1300 };
    expect(speeds([page])).toEqual({ kind: "speeds", of: "Page", rows: [{ name: "/me", slow: "1.3 s", middle: "81 ms", log: { route: "/me" } }], empty: "Nothing yet." });
    expect([speeds([{ ...page, kind: "action" }]).of, speeds([page, { ...page, kind: "action" }]).of, speeds([]).of]).toEqual(["Change", "Page or change", "Page"]);
  });
});
