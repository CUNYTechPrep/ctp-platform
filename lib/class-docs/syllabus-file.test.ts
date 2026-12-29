import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { fileFor } from "./files";
import { readSyllabus, saidTo } from "./syllabus-file";

describe("a syllabus file", () => {
  it("has a heading for each week, a few lines, and then the text", () => {
    const { weeks, pages, problems } = readSyllabus(`# Web dev

Anything up here is for whoever edits it.

## Week 2: Boats

- Speaker: Sam Sample
* speaker (tuesday): Robin Example
- Note: Bring string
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
      speakers: [{ section: null, text: "Sam Sample" }, { section: "tuesday", text: "Robin Example" }],
      notes: [{ section: null, text: "Bring string" }],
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
    const { weeks, problems } = readSyllabus(["## Week 1: A", "- Speaker:", "- Link: slides.example", "- Link: [x](javascript:alert(1))", "- Link: [x](//example.com)", "- Date (Friday): soon", "- Speker: Sam", "", "Text", "## Week 1: Again", "## Week 40: Late", "## Wek 2: B", "## Ladder"].join("\n"));
    expect(weeks).toHaveLength(1);
    expect(weeks[0]).toMatchObject({ title: "A", speakers: [], links: [], dates: [], body: "- Speker: Sam\n\nText" });
    expect(problems.map(({ line }) => line)).toEqual([2, 3, 4, 5, 6, 7, 10, 11, 12, 13]);
    expect(problems[5]!.message).toContain("\"Speker:\" isn't a line we know");
  });

  it("leaves code and comments alone", () => {
    const { weeks, problems } = readSyllabus("## Week 1: A\r\n\r\nText\r\n\r\n```md\r\n## Week 2: not a week\r\n```\r\n<!--\n## Week 3: later\n-->\n## Nothing");
    expect(weeks).toHaveLength(1);
    expect(weeks[0]!.body).toBe("Text\n\n```md\n## Week 2: not a week\n```\n\n\n\n## Nothing".trim());
    expect(problems.map(({ line }) => line)).toEqual([11]);
  });

  it("gives a section its own speaker, or everyone's", () => {
    const said = [{ section: null, text: "Sam" }, { section: "Tuesday", text: "Robin" }];
    expect(saidTo(said, "Tuesday 6:30 PM")).toBe("Robin");
    expect(saidTo(said, "Friday 3:00 PM")).toBe("Sam");
    expect(saidTo([said[1]!], "Friday 3:00 PM")).toBe("");
    expect(saidTo([{ section: "Tue", text: "Robin" }], "Tuesday 6:30 PM")).toBe("");
  });
});

describe("the file in this repo", () => {
  const LOCAL = { BETTER_AUTH_URL: "http://localhost:3000", DATABASE_URL: "postgresql://ctp@localhost:5432/ctp" };
  it("is made up, has nothing wrong, and never shows in production", () => {
    const made = readSyllabus(readFileSync("examples/class-docs/web-dev.md", "utf8"));
    expect(made.problems).toEqual([]);
    expect(made.weeks.map(({ week }) => week)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(fileFor("WEB_DEV", LOCAL)).toEqual(made);
    expect(fileFor("WEB_DEV", { IS_SAMPLE: "1" })).toEqual(made);
    expect(fileFor("DATA_SCIENCE", LOCAL).weeks).toEqual([]);
    expect(fileFor("WEB_DEV", { BETTER_AUTH_URL: "https://platform.example", DATABASE_URL: "postgresql://ctp@db.example/ctp" })).toEqual({ weeks: [], pages: [], problems: [] });
  });
});
