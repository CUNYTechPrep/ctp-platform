import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { readProblemFolders } from "../../scripts/homework/read-folder";
import { parseProblem, parseProblems, splitSettings, type ProblemFolder } from "./problem-files";

const examples = readProblemFolders(fileURLToPath(new URL("../../examples/homework", import.meta.url)));
const example = (slug: string): ProblemFolder => {
  const { folder, files } = examples.find((item) => item.folder.endsWith(slug))!;
  return { folder, files: { ...files } };
};
const errorsOf = (folder: ProblemFolder) => {
  const result = parseProblem(folder);
  return result.ok ? [] : result.errors;
};
const edited = (slug: string, file: string, change: (text: string) => string) => {
  const folder = example(slug);
  folder.files[file] = change(folder.files[file]!);
  return errorsOf(folder);
};

describe("the examples in this repo", () => {
  it("all pass", () => expect(parseProblems(examples.map(({ folder, files }) => ({ folder, files })))).toMatchObject({ ok: true }));
  it("become what the page needs", () => {
    const result = parseProblem(example("01-longest-name"));
    expect(result).toMatchObject({
      ok: true,
      problem: { cohortSlug: "spring-2027", week: 1, position: 1, slug: "longest-name", kind: "CODE", hintsOn: true, diagramsOn: false, testParams: ["names"], starters: { python: { functionName: "longest_name" } } },
    });
    if (result.ok) expect(result.problem.hints.map(({ tier }) => tier)).toEqual([1, 2, 3, 4]);
  });
});

describe("splitSettings", () => {
  it("reads values, quotes, colons and lists", () => {
    expect(splitSettings('---\ntitle: "Say \\"hi\\": a test"\nweek: 1\n# a comment\nneverSay:\n  - "a: b"\n  - c\n---\nBody')).toEqual({
      settings: { title: 'Say "hi": a test', week: "1", neverSay: ["a: b", "c"] },
      body: "Body",
    });
  });
  it("is null without the two lines", () => expect(splitSettings("title: x\n\nBody")).toBeNull());
});

describe("mistakes that stop an import", () => {
  it("a solution among the files", () => {
    const folder = example("01-longest-name");
    folder.files["staff/solution.ts"] = "x";
    expect(errorsOf(folder)).toEqual(["staff/solution.ts can't be imported. Solutions stay in the private repo."]);
  });
  it("a folder that doesn't match its settings", () => {
    expect(errorsOf({ ...example("01-longest-name"), folder: "spring-2027/week-04/02-longest-name" })).toHaveLength(2);
    expect(errorsOf({ ...example("01-longest-name"), folder: "../week-01/01-x" })).toHaveLength(1);
  });
  it("a setting nobody knows, or one that isn't built", () => {
    expect(edited("01-longest-name", "problem.md", (text) => text.replace("hints: true", "hnits: true"))).toEqual([expect.stringContaining("hnits")]);
    expect(edited("01-longest-name", "problem.md", (text) => text.replace("interviewer: false", "interviewer: true"))).toEqual(["interviewer: true isn't supported yet."]);
    expect(edited("01-longest-name", "problem.md", (text) => text.replace("diagrams: false", "diagrams: true"))).toHaveLength(1);
  });
  it("a missing file", () => {
    const folder = example("01-longest-name");
    delete folder.files["starter.py"];
    expect(errorsOf(folder)).toContain("A code problem needs starter.py.");
  });
  it("tests that call something else", () => {
    expect(edited("01-longest-name", "tests.json", (text) => text.replace('"longestName"', '"shortestName"'))).toEqual(["starter.ts has no function called shortestName, which the tests call."]);
    expect(edited("01-longest-name", "tests.json", (text) => text.replace('"params": ["names"]', '"params": ["guests"]'))).toHaveLength(3);
    expect(edited("01-longest-name", "tests.json", (text) => text.slice(0, -5))).toEqual([expect.stringContaining("isn't valid JSON")]);
  });
  it("a hint that gives it away, or is missing", () => {
    expect(edited("02-thirsty-plants", "staff/hints.md", (text) => text.replace("When exactly would", "Is it at least three? When would"))).toEqual([expect.stringContaining('"at least"')]);
    expect(edited("02-thirsty-plants", "staff/hints.md", (text) => text.replace("## Hint 3", "## Extra"))).toHaveLength(2);
  });
  it("a staff note that fellows could read", () => {
    const folder = example("03-library-hold");
    folder.files["problem.md"] += "\nTwo people, one copy.\n";
    expect(errorsOf(folder)).toEqual(["Hint 3 is repeated in something fellows read."]);
  });
  it("two problems in one spot", () => {
    const one = example("01-longest-name");
    const two = { ...one, folder: "spring-2027/week-01/01-other" };
    expect(parseProblems([one, two])).toEqual({ ok: false, errors: { [two.folder]: [expect.stringContaining("week 1 position 1")] } });
  });
});
