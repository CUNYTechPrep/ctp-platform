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
      problem: { semesterSlug: "spring-2027", week: 1, position: 1, slug: "longest-name", kind: "CODE", hintsOn: true, diagrams: "NONE", interview: { theirsToDecide: expect.any(Array) }, testParams: ["names"], starters: { python: { functionName: "longest_name" } } },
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
  it("a file nobody knows", () => {
    const folder = example("01-longest-name");
    folder.files["staff/answers.md"] = "x";
    expect(errorsOf(folder)).toEqual(["staff/answers.md can't be imported."]);
  });
  it("a solution in the wrong place, too long, or repeated in what fellows read, and without quoting it", () => {
    const writing = example("03-library-hold");
    writing.files["staff/solution.py"] = "print(1)";
    expect(errorsOf(writing)).toEqual([expect.stringContaining("staff/solution.md")]);
    expect(edited("01-longest-name", "staff/solution.md", () => "x".repeat(40_001))).toEqual([expect.stringContaining("at most")]);
    const line = "The loop is already there. Write the part that decides when `longest` changes.";
    const errors = edited("01-longest-name", "staff/solution.md", () => `Start here.\n${line}`);
    expect(errors).toEqual([expect.stringContaining("repeated")]);
    expect(JSON.stringify(errors)).not.toContain(line);
  });
  it("a folder that doesn't match its settings", () => {
    expect(errorsOf({ ...example("01-longest-name"), folder: "spring-2027/week-04/02-longest-name" })).toHaveLength(2);
    expect(errorsOf({ ...example("01-longest-name"), folder: "../week-01/01-x" })).toHaveLength(1);
  });
  it("a setting nobody knows, or that doesn't fit", () => {
    expect(edited("01-longest-name", "problem.md", (text) => text.replace("hints: true", "hnits: true"))).toEqual([expect.stringContaining("hnits")]);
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
  it("names that only look the same", () => {
    // One input called "names, ages" isn't two inputs.
    expect(edited("01-longest-name", "tests.json", (text) => text.replace('"params": ["names"]', '"params": ["names, ages"]').replace('"names":', '"names": [], "ages":'))).toContainEqual(expect.stringContaining("gives ages, names"));
    const dollar = example("01-longest-name");
    dollar.files["tests.json"] = dollar.files["tests.json"]!.replace('"longestName"', '"longest$"');
    dollar.files["starter.ts"] = dollar.files["starter.ts"]!.replaceAll("longestName", "longest$");
    expect(errorsOf(dollar)).toEqual([]);
    dollar.files["starter.ts"] = dollar.files["starter.ts"]!.replaceAll("longest$", "longest$er");
    expect(errorsOf(dollar)).toHaveLength(1);
  });
  it("a hint that gives it away, or is missing", () => {
    expect(edited("02-thirsty-plants", "staff/hints.md", (text) => text.replace("When exactly would", "Is it at least three? When would"))).toEqual([expect.stringContaining('"at least"')]);
    expect(edited("02-thirsty-plants", "staff/hints.md", (text) => text.replace("## Hint 3", "## Extra"))).toHaveLength(2);
  });
  it("an interviewer with nothing to work from, or with no hints", () => {
    expect(edited("02-thirsty-plants", "problem.md", (text) => text.replace("interviewer: false", "interviewer: true"))).toHaveLength(3);
    expect(edited("01-longest-name", "problem.md", (text) => text.replace("hints: true", "hints: false"))).toEqual([expect.stringContaining("needs hints: true")]);
  });
  it("facts that say too much, or aren't in the right shape", () => {
    const facts = (change: (text: string) => string) => edited("01-longest-name", "staff/facts.md", change);
    expect(facts((text) => text.replace("They do.", "Greater than you think."))).toEqual([expect.stringContaining('"greater than"')]);
    expect(facts((text) => text.replace("They do.", "word ".repeat(41)))).toEqual([expect.stringContaining("40 is the most")]);
    expect(facts((text) => text.replace("- **Do spaces take up room?**", "- Spaces?"))).toEqual([expect.stringContaining("write a fact as")]);
    expect(facts((text) => text.replace("## Theirs to decide", "## Theirs"))).toHaveLength(1);
    expect(facts((text) => text.replace("**Written question 2:**", "**Question 2:**"))).toHaveLength(1);
  });
  it("a fact that goes on over two lines is one fact", () => {
    const folder = example("01-longest-name");
    folder.files["staff/facts.md"] = folder.files["staff/facts.md"]!.replace('"Mary Ann" is eight.', '"Mary Ann"\n  is eight.');
    const result = parseProblem(folder);
    expect(result.ok && result.problem.interview!.facts[1]).toEqual({ question: "Do spaces take up room?", answer: 'They do. "Mary Ann" is eight.' });
  });
  it("a staff note that fellows could read", () => {
    const folder = example("03-library-hold");
    folder.files["problem.md"] += "\nTwo people, one copy.\n";
    expect(errorsOf(folder)).toEqual(["Hint 3 is repeated in something fellows read."]);
  });
  it("a Part 2 that opens after itself, or after a whole path", () => {
    const repo = (more: string) => parseProblem({ folder: "spring-2027/week-04/06-part-two", files: { "problem.md": `---\ntitle: Part two\nweek: 4\nposition: 6\nkind: REPO\n${more}\n---\nDo it.` } });
    expect(repo("opensAfter: part-one\ninterviewPrep: true")).toMatchObject({ ok: true, problem: { opensAfter: "part-one", interviewPrep: true, hintsOn: false, sheetHeading: "W4 Interview Prep Task: Part two" } });
    expect(repo("opensAfter: part-two")).toMatchObject({ ok: false, errors: ["It can't open after itself."] });
    expect(repo("opensAfter: week-03/05-part-one")).toMatchObject({ ok: false });
    expect(repo("interviewer: true")).toMatchObject({ ok: false, errors: ["There's nothing to talk about on a REPO item."] });
  });
  it("two problems in one spot", () => {
    const one = example("01-longest-name");
    const two = { ...one, folder: "spring-2027/week-01/01-other" };
    expect(parseProblems([one, two])).toEqual({ ok: false, errors: { [two.folder]: [expect.stringContaining("week 1 position 1")] } });
    // Two sections can each have their own there.
    const forSection = (folder: ProblemFolder, section: string) => ({ ...folder, files: { ...folder.files, "problem.md": folder.files["problem.md"]!.replace("---\n", `---\nsection: ${section}\n`) } });
    expect(parseProblems([forSection(one, "friday"), forSection(two, "tuesday")])).toMatchObject({ ok: true });
    expect(parseProblems([forSection(one, "friday"), two])).toMatchObject({ ok: false });
  });
  it("a folder with any name at all", () => {
    const result = parseProblems([example("01-longest-name"), { folder: "__proto__", files: {} }]);
    expect(result.ok ? [] : Object.keys(result.errors)).toEqual(["__proto__"]);
  });
});

describe("data science", () => {
  const TESTS = JSON.stringify({ function: { python: "tallest" }, params: ["path"], tests: ["a", "b", "c"].map((name) => ({ name, input: { path: "data/plants.csv" }, expected: "Fern" })) });
  /** Python only, with a dataset and a package, and without an app map. */
  const plants = (more: Record<string, string> = {}, settings = "track: data-science\npackages:\n  - pandas\n"): ProblemFolder => ({
    folder: "spring-2027/week-01/01-plants",
    files: { "problem.md": `---\ntitle: Plants\nweek: 1\nposition: 1\nkind: CODE\nhints: false\n${settings}---\nWhich plant is the tallest?`, "starter.py": "def tallest(path):\n    pass\n", "tests.json": TESTS, "data/plants.csv": "name,cm\nFern,40\n", "staff/solution.py": "def tallest(path):\n    return 'Fern'\n", ...more },
  });
  const without = (name: string) => {
    const folder = plants();
    delete folder.files[name];
    return folder;
  };

  it("can be in Python only", () => {
    const result = parseProblem(plants());
    expect(result).toMatchObject({ ok: true, problem: { track: "DATA_SCIENCE", appMap: null, packages: ["pandas"], data: [{ name: "plants.csv", content: "name,cm\nFern,40\n" }], starters: { python: { functionName: "tallest" } } } });
    if (result.ok) expect(result.problem.starters).not.toHaveProperty("typescript");
    expect(errorsOf(without("starter.py"))).toEqual(["A code problem needs starter.py."]);
    // Half of TypeScript is a mistake.
    expect(errorsOf(plants({ "starter.ts": "function tallest() {}" }))).not.toEqual([]);
  });

  it("changes nothing for web dev", () => {
    const errors = errorsOf(plants({}, ""));
    expect(errors).toEqual(expect.arrayContaining(["A code problem needs starter.ts.", "A code problem needs map.json."]));
  });

  it("only takes datasets and packages we can keep", () => {
    for (const name of ["data/Plants.csv", "data/plants.xlsx", "data/../x.csv", "data/more/plants.csv", "data/.csv"]) expect(errorsOf(plants({ [name]: "a" })), name).toEqual([expect.stringContaining(`${name} can't be imported. A dataset is`)]);
    for (const content of ["", "a\0b", "caf\uFFFD"]) expect(errorsOf(plants({ "data/plants.csv": content }))).toEqual([expect.stringContaining("isn't UTF-8 text")]);
    expect(errorsOf(plants({ "data/plants.csv": "é".repeat(300_000) }))).toEqual([expect.stringContaining("512 KB at most")]);
    for (const name of ["Pandas", "https://x.example/p.whl", "../x", "pandas==2"]) expect(errorsOf(plants({}, `track: data-science\npackages:\n  - ${name}\n`)), name).toHaveLength(1);
    expect(errorsOf(plants({}, "track: data-science\npackages:\n  - pandas\n  - pandas\n"))).toHaveLength(1);
  });

  describe("a notebook", () => {
    const cell = (cell_type: string, source: string | string[], more = {}) => ({ cell_type, metadata: {}, source, ...more });
    const code = (source: string | string[], outputs: unknown[] = []) => cell("code", source, { outputs, execution_count: null });
    const notebook = (cells: unknown[], more = {}) => JSON.stringify({ cells, metadata: {}, nbformat: 4, nbformat_minor: 5, ...more });
    const withNotebook = (content: string, more = {}) => plants({ "notebook.ipynb": content, ...more });

    it("goes with the datasets, as it is", () => {
      const content = notebook([cell("markdown", "# Plants"), code(["import pandas as pd\n", "pd.read_csv('data/plants.csv')"])]);
      expect(parseProblem(withNotebook(content))).toMatchObject({ ok: true, problem: { data: [{ name: "plants.csv" }, { name: "notebook.ipynb", content }] } });
    });

    it("has one name, and is a real one without results", () => {
      expect(errorsOf(plants({ "analysis.ipynb": notebook([code("1")]) }))).toEqual(["analysis.ipynb can't be imported. A notebook is called notebook.ipynb."]);
      expect(errorsOf(plants({ "data/notebook.ipynb": notebook([code("1")]) }))).toEqual([expect.stringContaining("data/notebook.ipynb can't be imported. A dataset is")]);
      for (const wrong of ["", "not json", "[]", notebook([]), notebook([code("1")], { nbformat: 3 }), notebook([cell("other", "1")]), notebook([code("caf\uFFFD")])]) expect(errorsOf(withNotebook(wrong)), wrong).toEqual([expect.stringContaining("isn't a notebook")]);
      expect(errorsOf(withNotebook(notebook([code("40 + 2", [{ output_type: "execute_result", data: { "text/plain": ["42"] } }])])))).toEqual([expect.stringContaining("Clear all outputs")]);
      expect(errorsOf(withNotebook(notebook([cell("markdown", "é".repeat(300_000))])))).toEqual([expect.stringContaining("512 KB at most")]);
    });

    it("has nothing left from its widgets, also with its outputs cleared", () => {
      const widgets = { "application/vnd.jupyter.widget-state+json": { state: { a: { state: { value: "42" } } } } };
      expect(errorsOf(withNotebook(notebook([code("1")], { metadata: { widgets } })))).toEqual([expect.stringContaining("widget state")]);
      expect(parseProblem(withNotebook(notebook([code("1")], { metadata: { kernelspec: { name: "python3" } } }))).ok).toBe(true);
    });

    it("doesn't have a line of the answer, and the import doesn't quote it", () => {
      const line = "The tallest one is found by sorting on height and taking the first.";
      const answer = "return max(rows, key=lambda row: float(row['height']))['name']";
      const given = "rows = list(csv.DictReader(open(path, encoding='utf-8')))";
      const solution = `def tallest(path):\n    ${given}\n    ${answer}\n`;
      const noted = errorsOf(withNotebook(notebook([cell("markdown", ["# Plants\n", line])]), { "staff/solution.md": `Notes\n${line}` }));
      expect(noted).toEqual([expect.stringContaining("staff/solution.md is repeated")]);
      const solved = errorsOf(withNotebook(notebook([code(["def tallest(path):\n", `    ${answer}`])]), { "staff/solution.py": solution }));
      expect(solved).toEqual([expect.stringContaining("A line of staff/solution.py is in notebook.ipynb")]);
      expect([...noted, ...solved].join()).not.toMatch(/sorting|lambda/);
      // What they start with can be in all three.
      const started = { "starter.py": `def tallest(path):\n    ${given}\n`, "staff/solution.py": solution };
      expect(parseProblem(withNotebook(notebook([code(given)]), started)).ok).toBe(true);
    });
  });
});
