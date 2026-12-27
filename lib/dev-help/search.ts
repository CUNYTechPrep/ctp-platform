// The search of the development help. The one of the help pages starts timers when it reads this many texts, and a
// Worker can't do that while it loads. This looks for each word as it's typed, which is enough for a few dozen files.

import type { Found } from "../docs/menu";
import type { Part } from "./text";
import { plainText } from "./text";

type Page = { url: string; title: string; description: string; parts: readonly Part[] };

const wordsOf = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);
/** How much of a paragraph fits in the list. It starts a little before the first word that was looked for. */
const MAX_TEXT = 160;
function around(text: string, word: string): string {
  const start = Math.max(0, text.toLowerCase().indexOf(word) - 40);
  const from = start === 0 ? 0 : text.indexOf(" ", start) + 1;
  const piece = text.slice(from, from + MAX_TEXT);
  return `${from > 0 ? "…" : ""}${piece}${from + MAX_TEXT < text.length ? "…" : ""}`;
}

/** Pages with all of these words, the ones with a word in the title first. Under each one are the headings and the texts with the most of them. */
export function searchPages(pages: readonly Page[], query: string, most: number): Found[] {
  const words = [...new Set(wordsOf(query))];
  if (words.length === 0) return [];
  const count = (text: string) => words.filter((word) => text.toLowerCase().includes(word)).length;
  const pageHits = pages
    .map((page) => {
      const texts = page.parts.flatMap(({ id, title, text }) => [...(id ? [{ id, type: "heading" as const, content: title }] : []), ...text.split(/\n\s*\n/).map((paragraph) => ({ id, type: "text" as const, content: plainText(paragraph).replace(/\s+/g, " ") }))]);
      const about = `${page.title} ${page.description}`;
      const everything = [about, ...texts.map(({ content }) => content)].join("\n");
      const hits = texts.map((one) => ({ ...one, words: count(one.content) })).filter((one) => one.words > 0);
      return { page, all: count(everything) === words.length, score: count(page.title) * 100 + count(page.description) * 10 + hits.filter(({ type }) => type === "heading").length, hits: hits.sort((a, b) => b.words - a.words || Number(b.type === "heading") - Number(a.type === "heading")) };
    })
    .filter(({ all }) => all)
    .sort((a, b) => b.score - a.score || a.page.title.localeCompare(b.page.title, "en"));
  return pageHits
    .flatMap(({ page, hits }) => [
      { id: page.url, url: page.url, content: page.title, type: "page" as const },
      ...hits.slice(0, 2).map(({ id, type, content }, index) => ({ id: `${page.url} ${index}`, url: id ? `${page.url}#${id}` : page.url, content: type === "heading" ? content : around(content, words.find((word) => content.toLowerCase().includes(word))!), type })),
    ])
    .slice(0, most);
}
