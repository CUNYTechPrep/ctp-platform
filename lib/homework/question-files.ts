// Reads the questions of a set from its files (docs/homework.md#question-sets): questions.md, and a folder in code/ for
// each question that's answered with code. Pure, like problem-files.ts. What fellows see and the right answers come
// out apart, and stay apart from here on.

import type { RunnerLanguage, RunnerTest } from "../runner/protocol";
import { MAX_OPTIONS, MAX_QUESTION_CHARS, MAX_QUESTIONS, type CodeQuestion, type KeyPart, type Question } from "./questions";

const CODE_FILE = /^(?:staff\/)?code\/(\d{2})\/(?:starter\.ts|starter\.py|tests\.json|solution\.ts|solution\.py)$/;
/** The files of a question answered with code, for the import. Solutions are only in staff/. */
export const isQuestionFile = (name: string) => CODE_FILE.test(name) && name.startsWith("staff/") === name.includes("solution.");

type Tests = { function: Partial<Record<RunnerLanguage, string>>; params: string[]; tests: RunnerTest[] };
/** From problem-files.ts, so a code question and a code problem have the same rules for their tests. */
export type ReadTests = (name: string, text: string, errors: string[]) => Tests | null;

export type QuestionSet = { questions: Question[]; key: KeyPart[] };

type Part = { number: number; /** A code block in it that the reader can't tell the end of. */ badFence: boolean; lines: { text: string; fenced: boolean }[] };

/** Lines that someone meant as something else than text. Fellows would read them, so with an answer in them they can't stay. */
const MEANT = [
  /^\s*(?:#{1,6}[\s*_]*question\b|[*_]{2,}\s*question\s*\d)/i,
  /^[\s>]*(?:(?:[-*+•]|\w{1,2}[.)])\s*)?[*_]*\[(?:\s*[xX]\s*|\s+)\](?![([:])/,
  /^[\s>]*(?:[-*+•]\s*)?[*_]*\s*(?:(?:right|correct)\s+)?(?:answer|why)\s*[*_]*\s*[:：]/i,
];
/** Whether a line only looks like a heading, an option, an answer or a why. The ones that are written right never get here. */
const isMeant = (text: string) => MEANT.some((pattern) => pattern.test(text));
const MISWRITTEN = "has a line that looks like a question heading, an option, an answer or a why, and isn't written like one. Fellows would see it. Write it like the examples, or put it in a code block.";

/** Each "## Question 3" with the lines under it. A heading inside a code block is code. */
function splitQuestions(markdown: string): { before: string; parts: Part[] } {
  const parts: Part[] = [];
  const before: string[] = [];
  let fence: string | null = null;
  for (const text of markdown.split(/\r?\n/)) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(text)?.[1] ?? null;
    const fenced = fence !== null || mark !== null;
    // "```code```" on one line starts a block that the rest of the page would end up in.
    if (fence === null && mark && text.trim().slice(mark.length).includes(mark[0]!) && parts.length > 0) parts.at(-1)!.badFence = true;
    if (fence === null) fence = mark;
    else if (mark && mark[0] === fence[0] && mark.length >= fence.length && text.trim() === mark) fence = null;
    const heading = fenced ? null : /^##\s+Question\s+(\d+)\s*$/.exec(text);
    if (heading) parts.push({ number: Number(heading[1]), badFence: false, lines: [] });
    else if (parts.length > 0) parts.at(-1)!.lines.push({ text, fenced });
    else before.push(text);
  }
  if (fence !== null && parts.length > 0) parts.at(-1)!.badFence = true;
  return { before: before.join("\n").trim(), parts };
}

type Read = { prompt: string; options: { text: string; right: boolean }[]; answer: string | null; why: string | null };

function readPart({ lines, badFence }: Part): Read | string {
  if (badFence) return "has a code block that doesn't close, or that opens and closes on one line. Put ``` on a line of its own before and after the code.";
  const prompt: string[] = [];
  const why: string[] = [];
  const options: Read["options"] = [];
  let answer: string | null = null;
  let at: "prompt" | "options" | "answer" | "why" = "prompt";
  for (const { text, fenced } of lines) {
    if (at === "why") {
      if (!fenced && isMeant(text)) return MISWRITTEN;
      why.push(text);
      continue;
    }
    const option = fenced ? null : /^[-*]\s+\[([ xX])\]\s+(.+)$/.exec(text);
    const said = fenced ? null : /^\*\*Answer:\*\*\s*(.*)$/.exec(text);
    const reason = fenced ? null : /^\*\*Why:\*\*\s*(.*)$/.exec(text);
    if (reason) {
      at = "why";
      why.push(reason[1]!);
    } else if (option) {
      if (at === "answer") return "has options and an **Answer:** line. Use one of them.";
      at = "options";
      options.push({ text: option[2]!.trim(), right: option[1] !== " " });
    } else if (said) {
      if (at === "options") return "has options and an **Answer:** line. Use one of them.";
      if (answer !== null) return "has two **Answer:** lines.";
      at = "answer";
      answer = said[1]!.trim().toLowerCase();
    } else if (!fenced && isMeant(text)) return MISWRITTEN;
    else if (at === "prompt") prompt.push(text);
    // An option can go on, on lines that start with spaces.
    else if (at === "options" && /^\s{2,}\S/.test(text)) options.at(-1)!.text += `\n${text.replace(/^ {1,6}/, "")}`;
    else if (text.trim() !== "") return "has text between its answers and **Why:**. Put it above the answers.";
  }
  return { prompt: prompt.join("\n").trim(), options, answer, why: why.join("\n").trim() || null };
}

export function parseQuestions(files: Record<string, string>, readTests: ReadTests): { ok: true; value: QuestionSet } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const { before, parts } = splitQuestions(files["questions.md"] ?? "");
  if (parts.length === 0) return { ok: false, errors: ['A question set needs questions.md, with a "## Question 1" heading for each question.'] };
  if (before) errors.push("questions.md has text above Question 1. What fellows read first goes in problem.md.");
  if (parts.length > MAX_QUESTIONS) errors.push(`A set can have ${MAX_QUESTIONS} questions at most.`);

  const codeFolders = new Set(Object.keys(files).flatMap((name) => CODE_FILE.exec(name)?.[1] ?? []));
  const questions: Question[] = [];
  const key: KeyPart[] = [];
  parts.forEach((part, index) => {
    const name = `Question ${part.number}`;
    if (part.number !== index + 1) {
      errors.push(`questions.md goes from ${index === 0 ? "the start" : `Question ${index}`} to ${name}. Number them 1, 2, 3 and so on.`);
      return;
    }
    const read = readPart(part);
    const folder = String(part.number).padStart(2, "0");
    const isCode = codeFolders.delete(folder);
    if (typeof read === "string") {
      errors.push(`${name} ${read}`);
      return;
    }
    const { prompt, options, answer, why } = read;
    if (!prompt) errors.push(`${name} has no text.`);
    if (prompt.length > MAX_QUESTION_CHARS || (why?.length ?? 0) > MAX_QUESTION_CHARS) errors.push(`${name} is longer than ${MAX_QUESTION_CHARS} characters.`);

    if (isCode) {
      if (options.length > 0 || answer !== null) errors.push(`${name} has a folder in code/, so it can't have options or an **Answer:** line too.`);
      const read = readCode(files, folder, name, readTests, errors);
      if (!read) return;
      questions.push({ type: "code", prompt, ...read.question });
      key.push({ right: null, solution: read.solution, why });
      return;
    }
    if (answer !== null) {
      if (answer !== "yes" && answer !== "no") errors.push(`${name}: write **Answer:** yes or **Answer:** no.`);
      questions.push({ type: "choice", prompt, options: ["Yes", "No"], several: false });
      key.push({ right: [answer === "yes" ? 0 : 1], solution: null, why });
      return;
    }
    if (options.length === 0) {
      errors.push(`${name} needs options ("- [ ] …" and "- [x] …"), a line with **Answer:** yes or no, or a folder code/${folder}.`);
      return;
    }
    const right = options.flatMap((option, place) => (option.right ? [place] : []));
    if (options.length < 2 || options.length > MAX_OPTIONS) errors.push(`${name} needs 2 to ${MAX_OPTIONS} options.`);
    if (right.length === 0) errors.push(`${name} has no right answer. Mark it with [x].`);
    else if (right.length === options.length && options.length > 1) errors.push(`${name} has only right answers.`);
    if (new Set(options.map(({ text }) => text)).size !== options.length) errors.push(`${name} has the same option twice.`);
    questions.push({ type: "choice", prompt, options: options.map(({ text }) => text), several: right.length > 1 });
    key.push({ right, solution: null, why });
  });
  for (const folder of codeFolders) errors.push(`code/${folder} has no "## Question ${Number(folder)}" in questions.md.`);
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: { questions, key } };
}

const LANGUAGES = [
  { language: "typescript", file: "ts", defines: (name: string) => new RegExp(`\\b(function|const|let)\\s+${name.replace(/\$/g, "\\$")}(?![\\w$])`) },
  { language: "python", file: "py", defines: (name: string) => new RegExp(`^def\\s+${name}\\b`, "m") },
] as const;

function readCode(files: Record<string, string>, folder: string, name: string, readTests: ReadTests, errors: string[]): { question: Pick<CodeQuestion, "starters" | "params" | "tests">; solution: KeyPart["solution"] } | null {
  const place = `code/${folder}`;
  const tests = files[`${place}/tests.json`]?.trim() ? readTests(`${place}/tests.json`, files[`${place}/tests.json`]!, errors) : null;
  if (!files[`${place}/tests.json`]?.trim()) errors.push(`${name} is answered with code, so it needs ${place}/tests.json.`);
  if (!tests) return null;
  const starters: CodeQuestion["starters"] = {};
  const solution: Partial<Record<RunnerLanguage, string>> = {};
  for (const { language, file, defines } of LANGUAGES) {
    const starter = files[`${place}/starter.${file}`];
    const finished = files[`staff/${place}/solution.${file}`];
    const functionName = tests.function[language];
    if (starter === undefined && finished === undefined && functionName === undefined) continue;
    if (!starter?.trim() || !finished?.trim() || functionName === undefined) {
      errors.push(`${name} needs all three for a language: ${place}/starter.${file}, staff/${place}/solution.${file}, and the function's ${language} name in tests.json.`);
      continue;
    }
    if (!defines(functionName).test(starter)) errors.push(`${place}/starter.${file} has no function called ${functionName}, which the tests call.`);
    starters[language] = { functionName, code: starter };
    solution[language] = finished.trimEnd();
  }
  if (Object.keys(starters).length === 0) errors.push(`${name} needs a starter in TypeScript, in Python or in both.`);
  return { question: { starters, params: tests.params, tests: tests.tests }, solution };
}
