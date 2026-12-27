// The words of a dev doc: its title, its headings and what the search looks through. The files in docs/ have no
// settings at the top, so the title is the first heading.

import GithubSlugger from "github-slugger";

/** Markdown as someone reads it: no links, no stars, no backticks. */
export const plainText = (markdown: string) => markdown.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<[A-Z][^>]*\/>/g, "").replace(/[*`]/g, "").trim();

export type Part = { /** Empty before the first heading. */ id: string; title: string; depth: number; text: string };
export type DevDoc = { title: string; description: string; /** What's under the title. */ body: string; parts: Part[] };

/** The settings of a design system page, or none for a file in docs/. */
function settingsOf(markdown: string): { title?: string; description?: string; rest: string } {
  const [all, settings] = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(markdown) ?? [];
  if (all === undefined) return { rest: markdown };
  const read = (name: string) => new RegExp(`^${name}: (.*)$`, "m").exec(settings!)?.[1];
  return { title: read("title"), description: read("description"), rest: markdown.slice(all.length) };
}

/** Headings get the same address as on GitHub, so a link to one works in both. */
export function readDoc(markdown: string): DevDoc {
  const { title: named, description, rest } = settingsOf(markdown);
  const first = named === undefined ? /^# (.+)$/m.exec(rest) : null;
  const body = first ? rest.slice(first.index + first[0].length).trim() : rest.trim();
  const slugger = new GithubSlugger();
  // GitHub counts the title too.
  if (first) slugger.slug(plainText(first[1]!));
  const parts: Part[] = [{ id: "", title: "", depth: 1, text: "" }];
  let inCode = false;
  for (const line of body.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) inCode = !inCode;
    const heading = inCode ? null : /^(#{2,6}) +(.+?)\s*#*$/.exec(line);
    if (heading) {
      const title = plainText(heading[2]!);
      parts.push({ id: slugger.slug(title), title, depth: heading[1]!.length, text: "" });
    } else parts.at(-1)!.text += `${line}\n`;
  }
  return { title: plainText(named ?? first?.[1] ?? "No title"), description: description ?? "", body, parts };
}
