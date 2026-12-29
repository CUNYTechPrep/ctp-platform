// Reads a syllabus: one Markdown file for a track, that's also fine to read as it is. Pure.
//
//   ## Week 3: Planning a lemonade stand
//
//   - Speaker: Wren Sample
//   - Speaker (Tuesday): Ollie Madeup
//   - Link: [Slides](https://example.com/slides)
//
//   Anything after that is the text of the week.
//
// A line it can't read never takes the rest down. It's in `problems`, with its number, for the instructors.

import { CLASS_PAGES, LAST_WEEK, type ClassPage } from "./parts";

/** For one section, by the first words of its name, or for all of them. */
type Said = { section: string | null; text: string };
export type FileWeek = { week: number; title: string; body: string; speakers: Said[]; notes: Said[]; dates: string[]; links: { text: string; href: string }[]; draft: boolean };
export type SyllabusProblem = { line: number; message: string };
export type SyllabusFile = { weeks: FileWeek[]; pages: { slug: ClassPage["slug"]; body: string; draft: boolean }[]; problems: SyllabusProblem[] };

const HEADING = /^##\s+(.+?)\s*#*$/;
const WEEK = /^week\s+(\d+)\s*(?:[:.-]\s*(.*))?$/i;
const TAG = /^\s*(?:[-*]\s+)?(speaker|note|date|link)\s*(?:\(([^)]+)\))?\s*:\s*(.*)$/i;
/** With or without a reason, so an unfinished week never shows because of how it's written. */
const DRAFT = /^\s*(?:[-*]\s+)?draft\s*(?:[:(.,-]|$)/i;
/** Looks like a tag, and isn't one we know. In a list right under a heading that's most likely a typo. */
const ALMOST = /^\s*[-*]\s+([A-Za-z]+)\s*(?:\([^)]+\))?\s*:\s/;
const LINK = /^\[([^\]]+)\]\((https:\/\/[^\s)]+|\/(?!\/)[^\s)]*)\)$/;
const FENCE = /^\s*(```|~~~)/;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function readSyllabus(source: string): SyllabusFile {
  const file: SyllabusFile = { weeks: [], pages: [], problems: [] };
  // A comment is for whoever edits the file. Its lines stay, so the numbers are still right.
  const lines = source.replace(/<!--[\s\S]*?(?:-->|$)/g, (comment) => comment.replace(/[^\n]/g, "")).split(/\r?\n/);
  const say = (at: number, message: string) => file.problems.push({ line: at + 1, message });
  let open: { is: FileWeek | SyllabusFile["pages"][number]; body: string[]; /** Still in the list right under the heading. */ tags: boolean } | null = null;
  let fence: string | null = null;
  const close = () => {
    if (open) open.is.body = open.body.join("\n").trim();
  };

  lines.forEach((line, at) => {
    const mark = FENCE.exec(line)?.[1];
    if (mark && (fence === null || fence === mark)) fence = fence === null ? mark : null;
    const heading = fence === null && !mark ? HEADING.exec(line)?.[1] : undefined;
    if (heading !== undefined) {
      const week = WEEK.exec(heading);
      const page = CLASS_PAGES.find(({ title }) => same(title, heading));
      if (week) {
        const number = Number(week[1]);
        close();
        const is: FileWeek = { week: number, title: week[2]?.trim() ?? "", body: "", speakers: [], notes: [], dates: [], links: [], draft: false };
        open = { is, body: [], tags: true };
        if (number < 1 || number > LAST_WEEK) say(at, `Weeks go from 1 to ${LAST_WEEK}, so nobody sees this one.`);
        else if (file.weeks.some((one) => one.week === number)) say(at, `Week ${number} is in the file twice. Only the first one shows.`);
        else file.weeks.push(is);
        return;
      }
      if (page) {
        close();
        const is = { slug: page.slug, body: "", draft: false };
        open = { is, body: [], tags: true };
        if (file.pages.some(({ slug }) => slug === page.slug)) say(at, `"${page.title}" is in the file twice. Only the first one shows.`);
        else file.pages.push(is);
        return;
      }
      if (open) say(at, `"${heading}" isn't a week or one of the pages. For a heading inside a week, use three: ###.`);
    }
    // What's above the first heading is for whoever edits the file.
    if (!open) return;
    if (open.tags) {
      if (line.trim() === "") return;
      // Bold around the name is fine too.
      const plain = line.replace(/\*\*/g, "");
      if (DRAFT.test(plain)) {
        open.is.draft = true;
        return;
      }
      const tag = TAG.exec(plain);
      if (tag) return readTag(open.is, tag, at);
      const almost = ALMOST.exec(plain)?.[1];
      if (almost) say(at, `"${almost}:" isn't a line we know, so it's part of the text. These are: Speaker, Note, Date, Link and Draft.`);
      open.tags = false;
    }
    open.body.push(line);
  });
  close();
  file.weeks.sort((a, b) => a.week - b.week);
  return file;

  function readTag(is: FileWeek | SyllabusFile["pages"][number], [, name, section, rest]: RegExpExecArray, at: number) {
    const tag = name!.toLowerCase();
    const text = rest!.trim();
    if (!("week" in is)) return void say(at, `"${name}:" is only for a week.`);
    if (text === "") return void say(at, `There's nothing after "${name}:".`);
    if (section !== undefined && tag !== "speaker" && tag !== "note") return void say(at, `Only Speaker and Note can be for one section. This one shows for nobody.`);
    if (tag === "speaker" || tag === "note") is[tag === "speaker" ? "speakers" : "notes"].push({ section: section?.trim() ?? null, text });
    else if (tag === "date") is.dates.push(text);
    else {
      const link = LINK.exec(text);
      if (link) is.links.push({ text: link[1]!, href: link[2]! });
      else say(at, "A link looks like this: [Slides](https://example.com/slides). It starts with https:// or, for a page here, with /.");
    }
  }
}

/** What one section reads: its own line if there is one, or else everyone's. A section goes by the first words of its name, like Tuesday. */
export function saidTo(said: readonly Said[], sectionName: string): string {
  const name = sectionName.toLowerCase();
  const own = said.find(({ section }) => section !== null && (name === section.toLowerCase() || name.startsWith(`${section.toLowerCase()} `)));
  return (own ?? said.find(({ section }) => section === null))?.text ?? "";
}
