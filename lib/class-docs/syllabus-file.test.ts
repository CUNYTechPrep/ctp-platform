import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { fileOf, hasSyllabus, inMenu, linkOf } from "./files";
import { CLASS_PAGES } from "./parts";
import { partsFor, readSyllabus, saidTo, sectionProblems } from "./syllabus-file";

describe("a syllabus file", () => {
  it("has a heading for each week, a few lines, and then the text", () => {
    const { weeks, pages, problems } = readSyllabus(`# Web dev

Anything up here is for whoever edits it.

## Week 2: Boats

- Speaker: Sam Sample
* speaker (tuesday): Robin Example
- Note: Bring string
- Class: Standup, Folding, Quiz
- Date: Monday, February 22, your idea is due
- Link: [Slides](https://example.com/a?b=c)
- Link: [How teams work](/docs/your-team)

We fold a boat.

- **Demo:** two minutes
- Speaker: this one is part of the text

### Bring

Paper.

## Week 1
## Homework guide

Open it.
`);
    expect(problems).toEqual([]);
    expect(weeks.map(({ week }) => week)).toEqual([1, 2]);
    expect(weeks[0]).toMatchObject({ title: "", body: "", draft: false });
    expect(weeks[1]).toEqual({
      week: 2,
      title: "Boats",
      body: "We fold a boat.\n\n- **Demo:** two minutes\n- Speaker: this one is part of the text\n\n### Bring\n\nPaper.",
      speakers: [{ section: null, text: "Sam Sample", line: 7 }, { section: "tuesday", text: "Robin Example", line: 8 }],
      notes: [{ section: null, text: "Bring string", line: 9 }],
      classLines: [{ section: null, text: "Standup, Folding, Quiz", line: 10 }],
      dates: ["Monday, February 22, your idea is due"],
      links: [{ text: "Slides", href: "https://example.com/a?b=c" }, { text: "How teams work", href: "/docs/your-team" }],
      draft: false,
    });
    expect(pages).toEqual([{ slug: "homework-guide", body: "Open it.", draft: false }]);
  });

  it("keeps a draft a draft, however it's written", () => {
    for (const line of ["- Draft", "- Draft:", "- draft: not ready", "* DRAFT : later", "Draft: later", "- **Draft:** later", "- Draft (birds)", "**Draft**"]) expect(readSyllabus(`## Week 1: A\n\n${line}\n\nText`).weeks[0], line).toMatchObject({ draft: true, body: "Text" });
  });

  it("doesn't take a sentence for a draft, and doesn't need a list", () => {
    expect(readSyllabus("## Week 1: A\n\n**Speaker:** Sam\nDraft a plan for the stand.").weeks[0]).toMatchObject({ draft: false, speakers: [{ text: "Sam" }], body: "Draft a plan for the stand." });
  });

  it("says which line it can't read, and keeps the rest", () => {
    const { weeks, problems } = readSyllabus(["## Week 1: A", "- Speaker:", "- Link: slides.example", "- Link: [x](javascript:alert(1))", "- Link: [x](//example.com)", "- Link: [x](/\\example.com)", "- Link: [x](https://example.com\\a)", "- Date (Friday): soon", "- Speker: Sam", "", "Text", "## Week 1: Again", "## Week 40: Late", "## Wek 2: B", "## Ladder"].join("\n"));
    expect(weeks).toHaveLength(1);
    expect(weeks[0]).toMatchObject({ title: "A", speakers: [], links: [], dates: [], body: "- Speker: Sam\n\nText" });
    expect(problems.map(({ line }) => line)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 12, 13, 14, 15]);
    expect(problems[7]!.message).toContain("\"Speker:\" isn't a line we know");
  });

  it("leaves code and comments alone", () => {
    const { weeks, problems } = readSyllabus("## Week 1: A\r\n\r\nText\r\n\r\n```sh\r\n## not a heading\r\n- Draft\r\n```\r\n<!--\n## Week 3: later\n-->\nMore");
    expect(weeks).toHaveLength(1);
    expect(weeks[0]).toMatchObject({ draft: false, body: "Text\n\n```sh\n## not a heading\n- Draft\n```\n\n\n\nMore" });
    expect(problems).toEqual([]);
  });

  it("ends the week at a heading it can't read, and shows nobody what's under it", () => {
    for (const heading of ["## Week 6-7: Birds", "## Week 6/7: Birds", "##Week 6: Birds", "## Week6: Birds", " ## Week 6: Birds", "# Week 6: Birds", "### Week 6: Birds", "#Week 6: Birds", "## Wek 6: Birds", "## Birds", "##", "Week 6: Birds\n---", "Week 6: Birds\n==="]) {
      const { weeks, problems } = readSyllabus(`## Week 5: Boats\n\nWe fold a boat.\n\n${heading}\n\n- Draft\n\nNot ready.\n\n## Week 7: Kites\n\nWe fly one.`);
      expect(weeks.map(({ week, body, draft }) => [week, body, draft]), heading).toEqual([[5, "We fold a boat.", false], [7, "We fly one.", false]]);
      expect(problems, heading).toEqual([{ line: 5, message: expect.stringContaining("nobody sees it or what's under it") }]);
    }
    // The first one too, and not what's above the weeks for whoever edits the file.
    expect(readSyllabus("# Web dev\n\n## How to\n\nHi\n\n##Week 1: A\n\nText")).toMatchObject({ weeks: [], problems: [{ line: 7 }] });
    expect(readSyllabus("## Week 5: Boats\n\n### Bring\n\nPaper\n\n---\n\n### Week 6 is next\n\nMore")).toMatchObject({ weeks: [{ body: "### Bring\n\nPaper\n\n---\n\n### Week 6 is next\n\nMore" }], problems: [] });
  });

  it("reads a week with another dash, or without one", () => {
    for (const heading of ["## Week 6 \u2013 Birds", "## Week 6 \u2014 Birds", "## Week 6 Birds", "## week 6. Birds", "## Week 6 - Birds"]) expect(readSyllabus(`## Week 5: Boats\n\nText\n\n${heading}\n\n- Draft`), heading).toMatchObject({ weeks: [{ week: 5, body: "Text", draft: false }, { week: 6, title: "Birds", draft: true }], problems: [] });
  });

  it("takes any line in the first list with the word draft for a draft, and says so", () => {
    for (const list of ["- Status: draft", "- *Draft for now*", "- Note: a draft", "- Speker: Sam\n\n- status is DRAFT", "+ [ ] draft it", "- Speaker: Sam\n  (still a draft)", "\u2013 Draft it"]) {
      const { weeks, problems } = readSyllabus(`## Week 1: A\n\n${list}\n\nText`);
      expect(weeks[0]?.draft, list).toBe(true);
      expect(problems.at(-1)?.message, list).toContain('Write that as "- Draft"');
    }
    for (const list of ["- *Draft*", "- _Draft_", "*Draft*", "[draft]", "- Speker: Sam\n- **Draft**", "1. Draft", "2) Draft: not ready", "- Drafts:", "Drafts: later", "Draft week, not ready"]) expect(readSyllabus(`## Week 1: A\n\n${list}\n\nText`).weeks[0]?.draft, list).toBe(true);
    expect(readSyllabus("## Week 1: A (draft)\n\nText")).toMatchObject({ weeks: [{ draft: true, title: "A (draft)", body: "Text" }], problems: [{ line: 1 }] });
    for (const line of ["1. Draft", "Draft week: come back later"]) expect(readSyllabus(`## Week 1: A\n\nText\n\n${line}`), line).toMatchObject({ weeks: [{ draft: true, body: "Text" }], problems: [{ line: 5 }] });
    // A typo doesn't end the list, and a sentence above it doesn't show the week either.
    expect(readSyllabus("## Week 1: A\n\n- Speker: Sam\n- Speaker: Robin\n- Draft: not ready yet\n\nText")).toMatchObject({ weeks: [{ draft: true, speakers: [{ text: "Robin" }], body: "- Speker: Sam\n\nText" }], problems: [{ line: 3 }] });
    expect(readSyllabus("## Week 1: A\n\nWe fold a boat.\n- Draft: not ready yet")).toMatchObject({ weeks: [{ draft: true, body: "We fold a boat." }], problems: [{ line: 4 }] });
    expect(readSyllabus("## Week 1: A\n\nText\n\n- Draft\n")).toMatchObject({ weeks: [{ draft: true, body: "Text" }], problems: [{ line: 5 }] });
    expect(readSyllabus("## Homework guide\n\n- Status: draft\n\nText").pages[0]).toMatchObject({ draft: true });
    for (const text of ["Text\n\n- Write a draft", "- Drafting a plan", "1. Draft a plan"]) expect(readSyllabus(`## Week 1: A\n\n${text}`), text).toMatchObject({ weeks: [{ draft: false, body: text }], problems: [] });
  });

  it("hides what comes after a code block that was left open", () => {
    const left = readSyllabus("## Week 1: A\n\nText\n\n```\ncode\n\n## Week 2: B\n\n- Draft\n\nNot ready.");
    expect(left).toMatchObject({ weeks: [{ week: 1, body: "Text" }], problems: [{ line: 5, message: expect.stringContaining("has no end") }] });
    // The start of the next block ends this one. Then it isn't sure what belongs to which week, up to the next heading.
    const next = readSyllabus("## Week 1: A\n\nText\n\n```\ncode\n\n## Week 2: B\n\n- Draft\n\nNot ready.\n\n```\nmore code\n~~~\n## Week 3: C\n~~~\nMore\n## Week 4: D\n\nLast");
    expect(next.weeks.map(({ week, body }) => [week, body])).toEqual([[1, "Text"], [4, "Last"]]);
    expect(next.problems).toEqual([{ line: 5, message: expect.stringContaining("the heading of a week") }]);
    // Only the same marks end it, with nothing after them.
    const inside = "````\n```\ncode\n```js\n````";
    expect(readSyllabus(`## Week 1: A\n\n${inside}\n\n## Week 2: B`)).toMatchObject({ weeks: [{ body: inside }, { week: 2 }], problems: [] });
    expect(readSyllabus("## Week 1: A\n\nText\n\n```\ncode\n```js\n\n## Week 2: B")).toMatchObject({ weeks: [{ body: "Text" }], problems: [{ line: 5 }] });
    expect(readSyllabus("## Week 1: A\n\nText\n<!-- later\n## Week 2: B")).toMatchObject({ weeks: [{ body: "Text" }], problems: [{ line: 4, message: expect.stringContaining("no end") }] });
  });

  it("sees a week in a code block without a mark before its title too", () => {
    const { weeks, problems } = readSyllabus("## Week 1: A\n\nText\n\n```\ncode\n\n## Week 2 Birds\n\n- Draft\n\nNot ready.\n\n```\n\nMore");
    expect(weeks).toMatchObject([{ week: 1, body: "Text" }]);
    expect(problems).toEqual([{ line: 5, message: expect.stringContaining("the heading of a week") }]);
  });

  it("takes comments out, and leaves them in code", () => {
    const code = '```js\nconst start = "<!--";\n```';
    expect(readSyllabus(`## Week 1: A\n\n${code}\n\n## Week 2: B\n\nOne <!-- two\n${"```"}\nthree --> four <!-- five --> six`)).toMatchObject({ weeks: [{ body: code }, { body: "One \n\n four  six" }], problems: [] });
  });

  it("goes on with a comment when code starts right before it", () => {
    const { weeks, problems } = readSyllabus("## Week 1: A\n\n<!-- one -->``` <!-- two\nOnly for us\n-->\nText\n\n## Week 2: B");
    expect([weeks.map(({ week, body }) => [week, body]), problems]).toEqual([[[1, "Text"], [2, ""]], []]);
  });

  it("keeps what's further in with the line above it", () => {
    const { weeks, problems } = readSyllabus("## Week 1: A\n\n- Note (Tuesday): Room moved\n  to 205\n\n  for good\n- Note (Friday): Bring\n  - a pen\n- Link: [Slides](/slides)\n  with notes\n- More\n  text");
    expect(weeks[0]).toMatchObject({ notes: [{ section: "Tuesday", text: "Room moved to 205 for good" }, { section: "Friday", text: "Bring" }], links: [{ text: "Slides" }], body: "- More\n  text" });
    expect(problems).toEqual([8, 10].map((line) => ({ line, message: expect.stringContaining("belongs to the line above it") })));
  });

  it("gives a section its own speakers, or everyone's", () => {
    const { weeks } = readSyllabus("## Week 1: A\n\n- Speaker: Sam\n- Speaker: Ana\n- Speaker (Tuesday): Robin\n- Speaker (tues): Cy");
    expect(saidTo(weeks[0]!.speakers, "Tuesday 6:30 PM")).toEqual(["Robin", "Cy"]);
    expect(saidTo(weeks[0]!.speakers, "Friday 3:00 PM")).toEqual(["Sam", "Ana"]);
    expect(saidTo(weeks[0]!.speakers.slice(2), "Friday 3:00 PM")).toEqual([]);
    for (const [day, name] of [["Tue", "Tuesday"], ["Tues.", "Tuesday"], ["Tuesdays", "Tuesday"], ["Tuesday 6:30 PM", "Tuesday"], ["weds", "Wednesday"], ["Thurs", "Thursday"], ["fri", "Friday"], ["Tuesday", "Tue"]]) expect(saidTo([{ section: day!, text: "Robin", line: 1 }], `${name} 6:30 PM`), day).toEqual(["Robin"]);
  });

  it("has the parts of a class in the order they're written", () => {
    const partsOf = (list: string, section = "Friday 3:00 PM") => partsFor(readSyllabus(`## Week 1: A\n\n${list}\n\nText`).weeks[0]!, section);
    expect(partsOf("- Class: Standup, How to fold a boat, Quiz,Project time")).toEqual(["Standup", "How to fold a boat", "Quiz", "Project time"]);
    // However the line is written, on two lines, with a comma in brackets, and with the same part twice.
    for (const list of ["* **class:** Standup, Quiz", "Class : Standup, Quiz", "- Class: Standup,\n  Quiz", "- Class (Fri): Standup, Quiz"]) expect(partsOf(list), list).toEqual(["Standup", "Quiz"]);
    expect(partsOf("- Class: Folding (paper, then card), Quiz")).toEqual(["Folding (paper, then card)", "Quiz"]);
    expect(partsOf("- Class: Project time, Break, Project time")).toEqual(["Project time", "Break", "Project time"]);
    expect(partsOf("- Class: Boat race")).toEqual(["Boat race"]);
    // A section with a line of its own gets that one, and not the one for everyone.
    const two = "- Class: Standup, Quiz\n- Class (Tuesday): Standup, Speaker, Quiz";
    expect(partsOf(two)).toEqual(["Standup", "Quiz"]);
    expect(partsOf(two, "Tuesday 6:30 PM")).toEqual(["Standup", "Speaker", "Quiz"]);
    expect(partsOf("- Class (Tuesday): Standup")).toEqual([]);
  });

  it("says what's wrong with the parts of a class, and shows the rest of the week", () => {
    for (const [list, line, message, parts] of [
      ["- Class: Standup,, Quiz,", 3, "nothing between two commas", ["Standup", "Quiz"]],
      ["- Class: ,", 3, "nothing between two commas", []],
      ["- Class:", 3, 'nothing after "Class:"', []],
      ["- Class: Standup; Quiz; Project time", 3, "shows as one part", ["Standup; Quiz; Project time"]],
      ["- Class: Standup, [Quiz](/homework)", 3, "A link doesn't work in this line", ["Standup", "[Quiz](/homework)"]],
      ["- Class: Standup, https://example.com/quiz", 3, "A link doesn't work in this line", ["Standup", "https://example.com/quiz"]],
      ["- Class: Standup, Quiz\n- Class: Folding", 4, "another Class line for the same section", ["Standup", "Quiz"]],
      ["- Class (Fri): Standup, Quiz\n- Class (Friday): Folding", 4, "another Class line for the same section", ["Standup", "Quiz"]],
      ["- Clas: Standup, Quiz", 3, `"Clas:" isn't a line we know`, []],
      ["- Class: Standup\n  - Quiz", 4, "belongs to the line above it", ["Standup"]],
    ] as const) {
      const { weeks, problems } = readSyllabus(`## Week 1: A\n\n${list}\n\nText\n\n## Week 2: B`);
      expect(problems, list).toEqual([{ line, message: expect.stringContaining(message) }]);
      expect(partsFor(weeks[0]!, "Friday 3:00 PM"), list).toEqual(parts);
      expect(weeks[0]!.body, list).toMatch(/Text$/);
      expect(weeks).toHaveLength(2);
    }
    // A week without the line isn't wrong. Its page says so to instructors.
    expect(readSyllabus("## Week 1: A\n\nText")).toMatchObject({ weeks: [{ classLines: [] }], problems: [] });
    expect(readSyllabus("## Homework guide\n\n- Class: Standup").problems).toEqual([{ line: 3, message: expect.stringContaining("only for a week") }]);
    expect(sectionProblems(readSyllabus("## Week 1: A\n\n- Class (Tusday): Standup"), ["Tuesday 6:30 PM"])).toEqual([{ line: 3, message: expect.stringContaining('"Tusday"') }]);
  });

  it("tells instructors about a section there isn't", () => {
    const file = readSyllabus("## Week 1: A\n\n- Speaker (Tusday): Robin\n- Note (Fri): Room 5\n- Note (Friday 5:00 PM): Room 6\n- Speaker: Sam");
    expect(file.problems).toEqual([]);
    expect(sectionProblems(file, ["Friday 3:00 PM", "Tuesday 6:30 PM"])).toEqual([
      { line: 3, message: 'No section starts with "Tusday", so nobody sees this line. There\'s Friday 3:00 PM and Tuesday 6:30 PM.' },
      { line: 5, message: expect.stringContaining('"Friday 5:00 PM"') },
    ]);
    expect(sectionProblems(file, [])).toEqual([]);
  });
});

describe("the web dev file", () => {
  const file = readSyllabus(readFileSync("content/class-docs/web-dev.md", "utf8"));
  it("has nothing wrong, and has every week and page", () => {
    expect(file.problems).toEqual([]);
    expect(file.weeks.map(({ week }) => week)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(file.pages.map(({ slug }) => slug)).toEqual(CLASS_PAGES.map(({ slug }) => slug));
    expect(fileOf("WEB_DEV")).toEqual(file);
  });
  it("has no name of a speaker, because anyone can read it", () => {
    expect(file.weeks.flatMap(({ speakers }) => speakers).filter(({ text }) => text !== "Speaker")).toEqual([]);
  });
});

it("gives no link to someone whose only track has no syllabus yet", () => {
  expect([hasSyllabus("DATA_SCIENCE"), fileOf("DATA_SCIENCE"), linkOf("DATA_SCIENCE"), linkOf("WEB_DEV")]).toEqual([false, null, null, null]);
  expect(inMenu(["DATA_SCIENCE"])).toBe(false);
  expect(inMenu(["WEB_DEV", "DATA_SCIENCE"])).toBe(true);
  // They get a page that says what's missing.
  expect(inMenu([])).toBe(true);
});
