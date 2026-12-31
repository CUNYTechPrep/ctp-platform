// Reads a syllabus: one Markdown file for a track, that's also fine to read as it is. Pure.
//
//   ## Week 3: Planning a lemonade stand
//
//   - Speaker: Wren Sample
//   - Speaker (Tuesday): Ollie Madeup
//   - Class: Standup, How to price a cup, Quiz, Project time
//   - Link: [Slides](https://example.com/slides)
//
//   Anything after that is the text of the week.
//
// A line it can't read never takes the rest down. It's in `problems`, with its number, for the instructors. Where it isn't sure what a line
// means, less shows and not more: a week that isn't ready would be out otherwise.

import { CLASS_PAGES, LAST_WEEK, type ClassPage } from "./parts";

/** For one section, by the first words of its name, or for all of them. The line is where it is in the file. */
type Said = { section: string | null; text: string; line: number };
export type FileWeek = { week: number; title: string; body: string; speakers: Said[]; notes: Said[]; /** What the class is made of, in order, as it's written. `partsFor` has it as a list. */ classLines: Said[]; dates: string[]; links: { text: string; href: string }[]; draft: boolean };
export type SyllabusProblem = { line: number; message: string };
export type SyllabusFile = { weeks: FileWeek[]; pages: { slug: ClassPage["slug"]; body: string; draft: boolean }[]; problems: SyllabusProblem[] };

const HEADING = /^##\s+(.+?)\s*#*$/;
/** Every way to write a heading that isn't inside a week, also with a mistake in it: without the space, or with one before it. */
const BIG_HEADING = /^\s*(?:##(?!#)|#(?=\s))\s*(.*?)\s*#*$/;
/** The start of a week, however it's written. */
const LIKE_A_WEEK = /^\s*#+\s*[*_]*week\s*\d+[*_]*\s*(?:[:.,/&\-\u2013\u2014]|$)/i;
const UNDERLINE = /^\s*(?:=+|-{2,})\s*$/;
/** With any dash, or nothing, before the title. "Week 6-7" isn't one week. */
const WEEK = /^week\s+(\d+)(?!\d|\s*[.\-\u2013\u2014]\s*\d)(?=[\s:.\-\u2013\u2014]|$)\s*[:.\-\u2013\u2014]?\s*(.*)$/i;
const TAG = /^\s*(?:[-*]\s+)?(speaker|note|class|date|link)\s*(?:\(([^)]+)\))?\s*:\s*(.*)$/i;
/** With or without a reason, so an unfinished week never shows because of how it's written. */
const DRAFT = /^\s*(?:(?:[-*+\u2022\u2013\u2014]|\d+[.)])\s+)?drafts?\s*(?:[:(.,-]|week\b|$)/i;
const A_BULLET = /^\s*(?:[-*+\u2022\u2013\u2014]|\d+[.)])\s/;
const DRAFT_WEEK = /^\s*drafts?\s+week\b/i;
const SAYS_DRAFT = /(?<![\p{L}\p{N}])drafts?(?![\p{L}\p{N}])/iu;
const onlySaysDraft = (line: string) => /^drafts?$/i.test(line.replace(/[^\p{L}\p{N}]/gu, ""));
/** A line of a list, or more of the one before it. */
const IN_A_LIST = /^(?:\s*[-*+\u2022\u2013\u2014]\s|\s+\S)/;
/** Looks like a tag, and isn't one we know. In a list right under a heading that's most likely a typo. */
const ALMOST = /^\s*[-*]\s+([A-Za-z]+)\s*(?:\([^)]+\))?\s*:\s/;
const LINK = /^\[([^\]]+)\]\((https:\/\/[^\s)\\]+|\/(?!\/)[^\s)\\]*)\)$/;
/** The start of a code block. It ends at the same marks, as many or more, with nothing after them. */
const FENCE = /^\s*(`{3,}(?=[^`]*$)|~{3,})/;
const endsFence = (line: string, fence: string) => line.trim().length >= fence.length && line.trim() === fence[0]!.repeat(line.trim().length);

const indentOf = (line: string) => /^\s*/.exec(line)![0].replaceAll("\t", "    ").length;

/** Every line stays, and what's in a comment goes. In a code block it's part of the code. */
function withoutComments(lines: readonly string[], noEnd: (at: number) => void): string[] {
  let fence: string | null = null;
  let from: number | null = null;
  const kept = lines.map((line, at) => {
    if (fence !== null) {
      if (endsFence(line, fence)) fence = null;
      return line;
    }
    let [out, rest] = ["", line];
    if (from !== null || !FENCE.test(line)) {
      for (;;) {
        if (from !== null) {
          const end = rest.indexOf("-->");
          if (end < 0) {
            rest = "";
            break;
          }
          rest = rest.slice(end + 3);
          from = null;
        }
        const start = rest.indexOf("<!--");
        if (start < 0) break;
        out += rest.slice(0, start);
        rest = rest.slice(start + 4);
        from = at;
      }
    }
    out += rest;
    // While a comment goes on, a line can't start code.
    fence = from === null ? (FENCE.exec(out)?.[1] ?? null) : null;
    return from !== null && FENCE.test(out) ? "" : out;
  });
  if (from !== null) noEnd(from);
  return kept;
}

/** The lines that can be for one section, and where they go. */
const FOR_ONE = { speaker: "speakers", note: "notes", class: "classLines" } as const;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function readSyllabus(source: string): SyllabusFile {
  const file: SyllabusFile = { weeks: [], pages: [], problems: [] };
  const say = (at: number, message: string) => file.problems.push({ line: at + 1, message });
  // A comment is for whoever edits the file. Its lines stay, so the numbers are still right.
  const lines = withoutComments(source.split(/\r?\n/), (at) => say(at, "This comment has no end, so nobody sees what comes after it. End it with -->."));
  type Open = {
    is: FileWeek | SyllabusFile["pages"][number];
    body: string[];
    /** Still in the list right under the heading, also after a line that isn't one we know. */
    tags: boolean;
    /** The line we know that came last, and what it said. Whatever is further in belongs to it. */
    under: { indent: number; said: Said | null } | null;
  };
  let open: Open | null = null;
  /** Something was opened before. What's above the first heading is for whoever edits the file. */
  let began = false;
  let code: { fence: string; at: number; lines: string[]; hasWeek: boolean } | null = null;
  const close = () => {
    if (open) open.is.body = open.body.join("\n").trim();
    open = null;
  };
  const isPage = (heading: string) => CLASS_PAGES.find(({ title }) => same(title, heading));
  const endOfFile = () => {
    // Every week after it would be in the block otherwise.
    if (code) say(code.at, "This code block has no end, so nobody sees it or anything after it. Close it with the same marks on a line of their own.");
    close();
  };

  lines.forEach((line, at) => {
    if (code) {
      code.lines.push(line);
      const inCode = HEADING.exec(line)?.[1] ?? "";
      if (LIKE_A_WEEK.test(line) || WEEK.test(inCode) || isPage(inCode)) code.hasWeek = true;
      if (!endsFence(line, code.fence)) return;
      if (open && code.hasWeek) {
        // Most likely it was left open, and this is where another one starts.
        say(code.at, "This code block has the heading of a week or a page in it, so nobody sees it, or what comes after it up to the next heading. Close it with the same marks on a line of their own.");
        close();
      }
      open?.body.push(...code.lines);
      code = null;
      return;
    }
    const fence = FENCE.exec(line)?.[1];
    if (fence) {
      code = { fence, at, lines: [line], hasWeek: false };
      if (open) open.tags = false;
      return;
    }

    const heading = HEADING.exec(line)?.[1];
    const week = heading === undefined ? null : WEEK.exec(heading);
    const page = heading === undefined ? undefined : isPage(heading);
    if (week) {
      const number = Number(week[1]);
      close();
      const is: FileWeek = { week: number, title: week[2]?.trim() ?? "", body: "", speakers: [], notes: [], classLines: [], dates: [], links: [], draft: false };
      if (SAYS_DRAFT.test(is.title)) {
        is.draft = true;
        say(at, 'This heading says "draft", so only instructors see this week. Write that as "- Draft" under it. If the week is ready, use another word here.');
      }
      open = { is, body: [], tags: true, under: null };
      began = true;
      if (number < 1 || number > LAST_WEEK) say(at, `Weeks go from 1 to ${LAST_WEEK}, so nobody sees this one.`);
      else if (file.weeks.some((one) => one.week === number)) say(at, `Week ${number} is in the file twice. Only the first one shows.`);
      else file.weeks.push(is);
      return;
    }
    if (page) {
      close();
      const is = { slug: page.slug, body: "", draft: false };
      open = { is, body: [], tags: true, under: null };
      began = true;
      if (file.pages.some(({ slug }) => slug === page.slug)) say(at, `"${page.title}" is in the file twice. Only the first one shows.`);
      else file.pages.push(is);
      return;
    }
    // "Week 6: Birds" with a line of dashes under it is a heading in Markdown too.
    const above = open?.body.at(-1) ?? "";
    const underlined = UNDERLINE.test(line) && LIKE_A_WEEK.test(`#${above}`);
    const other = underlined ? above.trim() : LIKE_A_WEEK.test(line) ? line.replace(/^[\s#]+/, "").trim() : BIG_HEADING.exec(line)?.[1];
    if (other !== undefined) {
      // It isn't sure which week this is, so it's in none.
      if (LIKE_A_WEEK.test(`#${other}`)) say(underlined ? at - 1 : at, `"${other}" can't be read as a week, so nobody sees it or what's under it. Write it like this: ## Week 6: Its title.`);
      else if (began) say(at, `"${other}" isn't a week or one of the pages, so nobody sees it or what's under it. For a heading inside a week, use three: ###.`);
      if (underlined) open?.body.pop();
      close();
      return;
    }
    if (!open) return;

    const it = "week" in open.is ? "week" : "page";
    // Bold around the name is fine too.
    const plain = line.replace(/\*\*/g, "");
    if (onlySaysDraft(line) || (DRAFT.test(plain) && (open.tags || A_BULLET.test(line) || DRAFT_WEEK.test(plain)))) {
      open.is.draft = true;
      if (!open.tags) say(at, `This line says "Draft", so only instructors see this ${it}. Put it right under the heading. If the ${it} is ready, use another word here.`);
      return;
    }
    if (open.tags && line.trim() !== "") {
      const tag = TAG.exec(plain);
      const more = !tag && open.under && indentOf(line) > open.under.indent ? open.under : null;
      if (!tag && !IN_A_LIST.test(line)) open.tags = false;
      else if (SAYS_DRAFT.test(line)) {
        open.is.draft = true;
        say(at, `This line says "draft", so only instructors see this ${it}. Write that as "- Draft". If the ${it} is ready, use another word here, or put the line below the text.`);
      } else if (!tag && !more) {
        const almost = ALMOST.exec(plain)?.[1];
        if (almost) say(at, `"${almost}:" isn't a line we know, so it's part of the text. These are: Speaker, Note, Class, Date, Link and Draft.`);
      }
      if (tag) {
        open.under = { indent: indentOf(line), said: readTag(open.is, tag, at) };
        return;
      }
      // It isn't for everyone when the line above it is for one section.
      if (more) {
        const { said } = more;
        if (said && !A_BULLET.test(line)) said.text += ` ${plain.trim()}`;
        else say(at, "This belongs to the line above it, so nobody sees it. Put it all on one line.");
        return;
      }
      open.under = null;
    }
    // Not the empty lines before there's any text.
    if (line.trim() !== "" || open.body.length > 0) open.body.push(line);
  });
  endOfFile();
  file.problems.push(...file.weeks.flatMap(classProblems));
  file.problems.sort((a, b) => a.line - b.line);
  file.weeks.sort((a, b) => a.week - b.week);
  return file;

  function readTag(is: FileWeek | SyllabusFile["pages"][number], [, name, section, rest]: RegExpExecArray, at: number): Said | null {
    const tag = name!.toLowerCase();
    const text = rest!.trim();
    const no = (message: string) => {
      say(at, message);
      return null;
    };
    if (!("week" in is)) return no(`"${name}:" is only for a week.`);
    if (text === "") return no(`There's nothing after "${name}:".`);
    if (section !== undefined && !(tag in FOR_ONE)) return no(`Only Speaker, Note and Class can be for one section. This one shows for nobody.`);
    if (tag in FOR_ONE) {
      const said: Said = { section: section?.trim() ?? null, text, line: at + 1 };
      is[FOR_ONE[tag as keyof typeof FOR_ONE]].push(said);
      return said;
    }
    if (tag === "date") is.dates.push(text);
    else {
      const link = LINK.exec(text);
      if (link) is.links.push({ text: link[1]!, href: link[2]! });
      else say(at, "A link looks like this: [Slides](https://example.com/slides). It starts with https:// or, for a page here, with /, and has no \\ in it.");
    }
    return null;
  }
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day) => day.toLowerCase());
/** Tue, Tues and Tuesdays are all Tuesday. */
const inFull = (section: string) =>
  section
    .trim()
    .toLowerCase()
    .replace(/^([a-z]+)\.?(?=\s|$)/, (word, letters: string) => DAYS.find((day) => letters.length >= 3 && (day.startsWith(letters) || `${day}s` === letters)) ?? (letters === "weds" ? "wednesday" : word));
const isFor = (section: string, sectionName: string) => `${inFull(sectionName)} `.startsWith(`${inFull(section)} `);

/** What one section reads: its own lines if there are any, or else everyone's. A section goes by the first words of its name, like Tuesday. */
export function saidTo(said: readonly Said[], sectionName: string): string[] {
  const own = said.filter(({ section }) => section !== null && isFor(section, sectionName));
  return [...new Set((own.length > 0 ? own : said.filter(({ section }) => section === null)).map(({ text }) => text))];
}

/** Between the parts of a class. A comma in brackets is part of the words. */
const COMMA = /,(?![^()]*\))/;
/** What people write between the parts instead. */
const NOT_A_COMMA = /[;|>\u2192]/;
const A_LINK = /\[[^\]]*\]\(|https?:\/\//i;
const partsOf = (text: string) => text.split(COMMA).map((part) => part.trim());

/** What the class of one section is made of, in order. Its own line if there is one, or else everyone's. Empty when there's none. */
export function partsFor({ classLines }: Pick<FileWeek, "classLines">, sectionName: string): string[] {
  const [first = ""] = saidTo(classLines, sectionName);
  return partsOf(first).filter((part) => part !== "");
}

/** What's most likely a mistake in the lines with the parts of a class. The page works either way. */
function classProblems({ classLines }: FileWeek): SyllabusProblem[] {
  const whose = ({ section }: Said) => section && inFull(section);
  return classLines.flatMap((said, at) => {
    const parts = partsOf(said.text);
    const message = classLines.slice(0, at).some((other) => whose(other) === whose(said))
      ? "This week has another Class line for the same section above this one, so nobody sees this one. Put all the parts on one line."
      : parts.includes("")
        ? "There's nothing between two commas here, or before the first or after the last one. The other parts show."
        : A_LINK.test(said.text)
          ? "A link doesn't work in this line, so it shows the way it's written. Give it a line of its own, like this: - Link: [Slides](https://example.com/slides)."
          : parts.length === 1 && NOT_A_COMMA.test(said.text)
            ? "This shows as one part. Put a comma between the parts, like this: - Class: Standup, Quiz, Project time."
            : null;
    return message ? [{ line: said.line, message }] : [];
  });
}

/** The lines for a section that there isn't, for the instructors. Nobody sees those. */
export function sectionProblems({ weeks }: SyllabusFile, sectionNames: readonly string[]): SyllabusProblem[] {
  if (sectionNames.length === 0) return [];
  const names = new Intl.ListFormat("en", { type: "conjunction" }).format(sectionNames);
  return weeks
    .flatMap(({ speakers, notes, classLines }) => [...speakers, ...notes, ...classLines])
    .filter(({ section }) => section !== null && !sectionNames.some((name) => isFor(section, name)))
    .map(({ section, line }) => ({ line, message: `No section starts with "${section}", so nobody sees this line. There's ${names}.` }));
}
