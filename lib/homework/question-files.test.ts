import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { readProblemFolders } from "../../scripts/homework/read-folder";
import { contentHash } from "./import";
import { isImportFile, parseProblem, type ParsedProblem, type ProblemFolder } from "./problem-files";
import { fitsQuestions, isAnswered, scoreOf, unanswered, type Question } from "./questions";

const examples = readProblemFolders(fileURLToPath(new URL("../../examples/homework", import.meta.url)));
const example = (slug: string): ProblemFolder => structuredClone(examples.find(({ folder }) => folder.endsWith(slug))!);
const read = (folder: ProblemFolder): ParsedProblem => {
  const result = parseProblem(folder);
  if (!result.ok) throw new Error(result.errors.join("\n"));
  return result.problem;
};
const QUIZ = "06-park-quiz";
const MIXED = "07-snack-bar-questions";
const errorsWith = (questions: string, settings = "") => {
  const { folder, files } = example(QUIZ);
  const result = parseProblem({ folder, files: { "problem.md": files["problem.md"]!.replace("quiz: true\n", `quiz: true\n${settings}`), "questions.md": questions } });
  return result.ok ? [] : result.errors;
};

describe("a set of questions", () => {
  it("reads options, yes or no, and more than one right answer", () => {
    const { quiz, kind, sheetHeading, hintsOn, questionSet } = read(example(QUIZ));
    expect({ quiz, kind, sheetHeading, hintsOn }).toEqual({ quiz: true, kind: "QUESTIONS", sheetHeading: "W2 Quiz: The park quiz", hintsOn: false });
    expect(questionSet!.questions.map((question) => question.type === "choice" && [question.options.length, question.several])).toEqual([[4, false], [2, false], [3, false], [3, true]]);
    expect(questionSet!.key.map(({ right }) => right)).toEqual([[2], [1], [1], [0, 1]]);
    expect(questionSet!.key[1]!.why).toBe("9 comes after 8.");
  });

  it("reads code in both languages or in one", () => {
    const { questionSet } = read(example(MIXED));
    const code = questionSet!.questions.flatMap((question) => (question.type === "code" ? [question] : []));
    expect(code.map(({ starters }) => Object.keys(starters))).toEqual([["typescript", "python"], ["typescript"]]);
    expect(questionSet!.key.map(({ solution }) => solution && Object.keys(solution))).toEqual([null, null, ["typescript", "python"], ["typescript"]]);
  });

  it("keeps every answer out of the part that fellows get", () => {
    for (const slug of [QUIZ, MIXED]) {
      const { questions, key } = read(example(slug)).questionSet!;
      const seen = JSON.stringify(questions);
      for (const { why, solution } of key) for (const secret of [why, ...Object.values(solution ?? {})]) if (secret) expect(seen).not.toContain(JSON.stringify(secret).slice(1, -1));
      expect(seen).not.toMatch(/\[x\]|"right"|"why"|"solution"/i);
    }
  });

  it("gets no new version when only the key is corrected, and one when a question changes", () => {
    const change = (from: string, to: string) => {
      const folder = example(QUIZ);
      expect(folder.files["questions.md"]).toContain(from);
      folder.files["questions.md"] = folder.files["questions.md"]!.replace(from, to);
      return contentHash(read(folder));
    };
    const before = contentHash(read(example(QUIZ)));
    expect(change("**Answer:** no", "**Answer:** yes")).toBe(before);
    expect(change("9 comes after 8.", "It closed an hour before.")).toBe(before);
    expect(change("Is it open at 9?", "Is it open at 10?")).not.toBe(before);
  });

  it("takes a heading, options and an answer inside a code block as code", () => {
    const { folder, files } = example(QUIZ);
    const text = "## Question 1\n\nWhat is this?\n\n```md\n## Question 2\n- [x] no\n**Answer:** no\n```\n\n- [x] A note\n  with two lines\n- [ ] A song\n";
    const { questions, key } = read({ folder, files: { "problem.md": files["problem.md"]!, "questions.md": text } }).questionSet!;
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({ prompt: expect.stringContaining("## Question 2"), options: ["A note\nwith two lines", "A song"] });
    expect(key[0]!.right).toEqual([0]);
  });
});

describe("mistakes that stop an import", () => {
  const ok = "- [x] a\n- [ ] b\n";
  it.each([
    ["no questions", "Hello", "## Question 1"],
    ["text above the first one", `Hi\n\n## Question 1\nQ\n${ok}`, "problem.md"],
    ["a number that's missing", `## Question 1\nQ\n${ok}\n## Question 3\nQ\n${ok}`, "Number them"],
    ["no text", `## Question 1\n${ok}`, "no text"],
    ["no answers", "## Question 1\nQ", "needs options"],
    ["one option", "## Question 1\nQ\n- [x] a", "2 to 8 options"],
    ["no right answer", "## Question 1\nQ\n- [ ] a\n- [ ] b", "no right answer"],
    ["only right answers", "## Question 1\nQ\n- [x] a\n- [x] b", "only right answers"],
    ["the same option twice", "## Question 1\nQ\n- [x] a\n- [ ] a", "twice"],
    ["options and yes or no", `## Question 1\nQ\n${ok}\n**Answer:** yes`, "Use one of them"],
    ["another word than yes or no", "## Question 1\nQ\n**Answer:** maybe", "yes or **Answer:** no"],
    ["text after the options", `## Question 1\nQ\n${ok}\nOne more thing`, "above the answers"],
  ])("%s", (_, text, said) => expect(errorsWith(text)).toEqual([expect.stringContaining(said)]));

  it("a quiz that opens after something, and a quiz that isn't questions", () => {
    expect(errorsWith(`## Question 1\nQ\n${ok}`, "opensAfter: tidy-notes\n")).toEqual([expect.stringContaining("instructor opens a quiz")]);
    const writing = example("03-library-hold");
    writing.files["problem.md"] = writing.files["problem.md"]!.replace("kind: WRITING", "kind: WRITING\nquiz: true");
    writing.files["questions.md"] = "## Question 1";
    expect(parseProblem(writing)).toEqual({ ok: false, errors: [expect.stringContaining("can be a quiz"), expect.stringContaining("Only a QUESTIONS item")] });
  });

  it("code without its solution, without its question, or beside options", () => {
    const missing = example(MIXED);
    delete missing.files["staff/code/03/solution.py"];
    expect(parseProblem(missing)).toEqual({ ok: false, errors: [expect.stringContaining("needs all three")] });
    const extra = example(MIXED);
    extra.files["code/09/starter.ts"] = "x";
    expect(parseProblem(extra)).toEqual({ ok: false, errors: [expect.stringContaining('no "## Question 9"')] });
    const both = example(MIXED);
    both.files["questions.md"] = both.files["questions.md"]!.replace("An empty order costs 0.", `An empty order costs 0.\n\n${ok}`);
    expect(parseProblem(both)).toEqual({ ok: false, errors: [expect.stringContaining("folder in code/")] });
  });

  it("a solution where fellows' files are", () => {
    expect(isImportFile("staff/code/03/solution.ts")).toBe(true);
    expect(["code/03/solution.ts", "staff/code/03/starter.ts", "code/3/starter.ts", "code/03/../../x"].filter(isImportFile)).toEqual([]);
  });
});

describe("an answer that would show in the text", () => {
  const SECRET = "Forty-two";
  const set = (...lines: string[]) => ["## Question 1", "What is it?", ...lines, "", "## Question 2", "Q", "- [x] a", "- [ ] b"].join("\n");
  it.each([
    ["a why that isn't bold", set("- [x] a", "- [ ] b", "", `Why: ${SECRET}`)],
    ["a why with its colon outside", set("- [x] a", "- [ ] b", "", `**Why**: ${SECRET}`)],
    ["a why under an option", set("- [x] a", "- [ ] b", `  **Why:** ${SECRET}`)],
    ["a why in small letters", set(`why: ${SECRET}`, "- [x] a", "- [ ] b")],
    ["an option with a space in front", set(` - [x] ${SECRET}`, "- [x] a", "- [ ] b")],
    ["an option with a plus", set(`+ [x] ${SECRET}`, "- [x] a", "- [ ] b")],
    ["an option with a number", set(`1. [ ] ${SECRET}`, "- [x] a", "- [ ] b")],
    ["an option without a space", set(`- [x]${SECRET}`, "- [x] a", "- [ ] b")],
    ["an option under an option", set("- [x] a", `  - [ ] ${SECRET}`, "- [ ] b")],
    ["an answer that isn't bold", set(`Answer: ${SECRET}`, "- [x] a", "- [ ] b")],
    ["the right answer in words", set(`_Correct answer:_ ${SECRET}`, "- [x] a", "- [ ] b")],
    ["a heading with a small q", ["## Question 1", "Q", "- [x] a", "- [ ] b", "**Why:** x", "## question 2", SECRET].join("\n")],
    ["a heading in the text", set(`### Question 7 ${SECRET}`, "- [x] a", "- [ ] b")],
    ["a code block that never closes", set("```js", SECRET, "- [x] a", "- [ ] b")],
    ["a code block on one line", set(`\`\`\`${SECRET}\`\`\``, "- [x] a", "- [ ] b")],
  ])("%s stops the import, and isn't in what it says", (_, text) => {
    const errors = errorsWith(text);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toMatch(/^Question \d /);
    expect(errors.join()).not.toContain(SECRET);
  });

  it("lets ordinary text through", () => {
    expect(errorsWith(set("Why does this print [ ] twice? The answer is one of these:", "", "```ts", "// Answer: ask", "- [x] not an option", "```", "", "See [x](https://example.com), and arr[ ] too.", "- [x] a", "  - more", "- [ ] b", "**Why:** Because. The answer: a."))).toEqual([]);
  });
});

describe("answers", () => {
  const { questions, key } = read(example(MIXED)).questionSet!;
  const starter = (question: Question | undefined) => (question?.type === "code" ? question.starters.typescript!.code : "");
  it("counts picks, and never marks code", () => {
    expect(scoreOf(questions, { "1": { picked: [1] }, "2": { picked: [1] }, "3": { language: "typescript", code: { typescript: "const x = 1;" } } }, key)).toEqual({ right: 1, of: 2, code: 2, codeAnswered: 1 });
  });
  it("counts more than one right answer only when all of them are picked and nothing else", () => {
    const quiz = read(example(QUIZ)).questionSet!;
    const right = (picked: number[]) => scoreOf(quiz.questions, { "4": { picked } }, quiz.key).right;
    expect([right([0]), right([1, 0]), right([0, 1, 2]), right([])]).toEqual([0, 1, 0, 0]);
  });
  it("doesn't count the code they started with", () => {
    expect(isAnswered(questions[2]!, { code: { typescript: `${starter(questions[2])}\n` } })).toBe(false);
  });
  it("names only the ones that surely have no answer", () => {
    const both: Question = { type: "code", prompt: "", params: [], tests: [], starters: { typescript: { functionName: "f", code: "start" }, python: { functionName: "f", code: "begin" } } };
    const pick: Question = { type: "choice", prompt: "", options: ["a", "b"], several: true };
    expect(unanswered([pick, pick, pick, both, both], {})).toEqual([1, 2, 3, 4, 5]);
    // Emptied again, or the code they started with, is no answer. Code in the language they switched away from may be one.
    expect(unanswered([pick, pick, both, both, both], { "1": { picked: [0] }, "2": { picked: [] }, "3": { language: "python", code: { typescript: "mine", python: "begin" } }, "4": { language: "python", code: { python: " begin\n" } }, "5": { language: "python", code: { python: "mine" } } })).toEqual([2, 4]);
  });
  it("only takes answers that fit", () => {
    const fits = (replies: Parameters<typeof fitsQuestions>[0]) => fitsQuestions(replies, questions);
    expect([fits({ "1": { picked: [2] } }), fits({ "1": { picked: [] } }), fits({ "4": { language: "typescript" } })]).toEqual([true, true, true]);
    expect([fits({ "9": { picked: [0] } }), fits({ "1": { picked: [3] } }), fits({ "1": { picked: [0, 1] } }), fits({ "1": { code: {} } }), fits({ "3": { picked: [0] } }), fits({ "4": { language: "python" } })]).toEqual(Array(6).fill(false));
  });
});
