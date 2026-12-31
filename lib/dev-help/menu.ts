// The menu of the development help: the design system pages, and the dev docs by
// what they're about. A doc that isn't in a group here is under "More", so a new
// file in docs/ is in the menu without touching this one.

import { menuOf, type MenuGroup } from "../docs/menu";
import { addressOf, DEV_HELP } from "./links";

type Listed = string | { name: string; /** What the menu says, where the page's own title isn't enough. */ title: string };

const design = (name: string) => `${DEV_HELP}/design${name}`;
const doc = (name: string) => addressOf(`docs/${name}.md`);

const GROUPS: { name: string | null; pages: Listed[] }[] = [
  { name: null, pages: [DEV_HELP] },
  { name: "Start here", pages: ["local", "github-workflow", "opencode", "tests", "storybook", "page-error-gate", "help-pages"].map(doc) },
  { name: "Design system", pages: [design(""), design("/basics"), design("/ctp"), design("/homework"), { name: doc("design-system"), title: "How it's built" }] },
  { name: "People and access", pages: ["privacy", "auth", "permissions", "profiles", "cohorts"].map(doc) },
  { name: "Homework and AI", pages: ["homework", "code-runner", "ai", "brainstorm", "billing"].map(doc) },
  { name: "Data", pages: ["data-model", "migrations", "events", "experiments", "data-teams"].map(doc) },
  { name: "Running it", pages: ["platform-dashboard", "deploys", "restore", "tpm-brief"].map(doc) },
];

/** Every decision record is on this page, so the menu only has the page. */
const RECORDS = addressOf("docs/adr/README.md");

export type DevPage = { url: string; title: string };

export function devMenu(pages: readonly DevPage[]): MenuGroup[] {
  const titles = new Map(pages.map(({ url, title }) => [url, title]));
  const groups = GROUPS.map(({ name, pages: listed }) => ({
    name,
    pages: listed.flatMap((one) => {
      const { name: url, title } = typeof one === "string" ? { name: one, title: titles.get(one) } : one;
      return titles.has(url) ? [{ url, title: title!, description: "" }] : [];
    }),
  }));
  const seen = new Set(groups.flatMap((group) => group.pages.map(({ url }) => url)));
  const others = pages.filter(({ url }) => !seen.has(url) && url !== RECORDS && !url.startsWith(`${RECORDS}/`));
  return menuOf([...groups, { name: "More", pages: others.map(({ url, title }) => ({ url, title, description: "" })) }, { name: "Decisions", pages: titles.has(RECORDS) ? [{ url: RECORDS, title: "Decision records", description: "" }] : [] }]);
}

export type DecisionRecord = DevPage & { date: string; status: string };

/** The decision records, the newest first. Their file names start with the date. */
export function recordsOf(pages: readonly (DevPage & { text: string })[]): DecisionRecord[] {
  return pages
    .flatMap(({ url, title, text }) => {
      const date = url.startsWith(`${RECORDS}/`) ? /\/(\d{4}-\d\d-\d\d)-[^/]+$/.exec(url)?.[1] : undefined;
      // "Accepted. The catalogue is now…" and "Superseded by [title](…)" are both one word here.
      return date ? [{ url, title, date, status: /^- \*\*Status:\*\* (\w+)/m.exec(text)?.[1] ?? "" }] : [];
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}
