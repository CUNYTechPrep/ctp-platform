// The general view: what's failing, what's slow and what's being used on the whole platform. Its cards are
// made the same way as a feature's.

import { EVENT_CATALOG, isCatalogued } from "@/lib/events/catalog";
import { ABOUT_SPEEDS, byDay, count, list, most, number, routes, slowestFirst, speeds, sum, type Card } from "./feature";

const failing: Card[] = [
  {
    title: "Failed requests",
    about: "The platform answered with an error.",
    load: async (read) => {
      const uses = await read.uses();
      const [failed, all] = [sum(uses.filter(({ result }) => result === "failed")), sum(uses)];
      return number(failed, all === 0 ? "No requests yet" : `${((failed / all) * 100).toFixed(failed > 0 && failed / all < 0.001 ? 2 : 1)}% of ${count(all)}`);
    },
  },
  { title: "Failed each day", load: async (read) => byDay(read, (await read.uses()).filter(({ result }) => result === "failed"), ({ kind }) => (kind === "page" ? "Pages" : "Changes"), ["Pages", "Changes"]) },
  { title: "Where it failed", about: "Pages, and changes that someone sent.", load: async (read) => list(routes(most((await read.uses()).filter(({ result }) => result === "failed"), ({ route }) => route)), "Nothing failed.") },
  { title: "Problems in the log", about: "The last seven days, by name. Cloudflare has the details.", load: async (read) => list((await read.problems()).slice(0, 10).map(({ problem, says, count: times }) => ({ name: problem, note: says, count: times, log: { problem } })), "No problems.") },
];

const slowest = (kind: "page" | "action"): Card["load"] => async (read) =>
  speeds(slowestFirst((await read.speeds()).filter((speed) => speed.kind === kind)).slice(0, 10), "Not enough requests yet.");
const slow: Card[] = [
  { title: "Slowest pages on the server (P95)", about: `Until the answer began. ${ABOUT_SPEEDS}`, load: slowest("page") },
  { title: "Slowest pages in the browser (P95)", about: "Until the main content showed. Page speed, in the row above the title, has the rest.", load: async (read) => speeds(slowestFirst(await read.browserSpeeds("mainContent")).slice(0, 10), "Not enough pages measured yet.") },
  { title: "Slowest changes (P95)", about: ABOUT_SPEEDS, load: slowest("action") },
];

const used: Card[] = [
  { title: "Used each day", load: async (read) => byDay(read, (await read.uses()).filter(({ result }) => result === "ok" || result === "sent on"), ({ kind }) => (kind === "page" ? "Pages opened" : "Changes sent"), ["Pages opened", "Changes sent"]) },
  { title: "Most opened pages", load: async (read) => list(routes(most((await read.uses()).filter(({ kind, result }) => kind === "page" && result === "ok"), ({ route }) => route))) },
  { title: "Product events", about: "What people did, from our own database.", load: async (read) => list(most(await read.events(), ({ name }) => name).map((row) => ({ ...row, note: isCatalogued(row.name) ? EVENT_CATALOG[row.name].description : undefined }))) },
];

export const GENERAL: { title: string; cards: Card[] }[] = [
  { title: "What's failing", cards: failing },
  { title: "What's slow", cards: slow },
  { title: "What's being used", cards: used },
];
