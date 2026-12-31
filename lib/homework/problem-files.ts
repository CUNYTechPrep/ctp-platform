// Reads one problem's folder from the private homework repo and checks it. Pure,
// so the import route, the command that sends the files and the tests all use
// the same rules. docs/homework.md describes the files.
//
// No real homework problem, hint, solution or test goes in this repo.

import { z } from "zod";

import type { TrackName } from "../permissions";
import type { RunnerLanguage, RunnerTest } from "../runner/protocol";
import { appMapSchema, type Diagram } from "./diagram";
import { HINT_TIERS, hintProblems } from "./hint-rules";
import { isNotebookPath, NOTEBOOK, readNotebook } from "./notebook";
import { isQuestionFile, parseQuestions, type QuestionSet, type ReadTests } from "./question-files";
import { closingProblems, factProblems } from "./reply-rules";
import { STARTER_ZIP, starterZipProblems } from "./starter-zip";
import { TOUR_FILES, type TourName } from "../tours/steps";

export const HOMEWORK_KINDS = ["CODE", "WRITING", "TICK", "ENTRY", "REPO", "QUESTIONS", "PITCH", "TOUR"] as const;
export type HomeworkKindName = (typeof HOMEWORK_KINDS)[number];

/** The files an import may send. A set of questions has more, in code/ (isQuestionFile). */
export const IMPORT_FILES = ["problem.md", "questions.md", "starter.ts", "starter.py", "map.json", "tests.json", "staff/hints.md", "staff/facts.md", "staff/solution.ts", "staff/solution.py", "staff/solution.md"] as const;

/** A dataset. Fellows can download it, so nothing in it can be a secret. */
const DATA_FILE = /^data\/[a-z0-9][a-z0-9_-]{0,59}\.(?:csv|tsv|json|txt)$/;
export const isDataPath = (name: string) => name.startsWith("data/");

/** Whether an import reads it as text. starter.zip isn't. */
export const isImportFile = (name: string) => (IMPORT_FILES as readonly string[]).includes(name) || name === NOTEBOOK || isQuestionFile(name) || DATA_FILE.test(name);

const MAX_DATA_FILES = 10;
/** In bytes. The rows of the database hold them, so a big dataset is a link in problem.md. */
const MAX_DATA_FILE = 512 * 1024;
const MAX_DATA = 1024 * 1024;
/** The name to install it by, like scikit-learn. */
const PACKAGE = /^[a-z0-9]+(?:[-_.][a-z0-9]+)*$/;
const MAX_PACKAGES = 10;

const MAX_SOLUTION_CHARS = 40_000;
/** The lines of a solution that say something. A shorter one can be in what fellows read by chance. */
const longLines = (text: string | null) => (text ?? "").split("\n").map((line) => line.trim()).filter((line) => line.length >= 40);

export type ProblemFolder = { folder: string; files: Record<string, string>; /** What starter.zip is, as it is. */ starterZip?: Uint8Array };

export type ParsedProblem = {
  semesterSlug: string;
  week: number;
  position: number;
  slug: string;
  kind: HomeworkKindName;
  title: string;
  prompt: string;
  sheetHeading: string;
  /** Set when only one section has it. */
  sectionSlug: string | null;
  /** The track whose sections have it. */
  track: TrackName;
  /** The slug of the item that has to be turned in first. */
  opensAfter: string | null;
  /** For a PITCH item, the slug of the writing that a new pitch starts with. */
  startsFrom: string | null;
  /** Which one, for a TOUR item. */
  tour: TourName | null;
  /** Everyone sees it, and it's only required on a team without a project (required.ts). */
  interviewPrep: boolean;
  /** What fellows can draw their answer with. */
  diagrams: DiagramPiecesName;
  hintsOn: boolean;
  appMap: Diagram | null;
  /** Web dev always has both languages. Data science can have only Python. */
  starters: Starters | null;
  /** The Python packages it needs. */
  packages: string[];
  /** The code an Interview Prep Task starts from, as a zip with a git repo in it. */
  starterZip: Uint8Array | null;
  /** Its datasets, by name and without the folder, and its notebook. */
  data: DataFile[];
  testParams: string[];
  tests: RunnerTest[];
  neverSay: string[];
  hints: { tier: number; note: string; writtenHint: string }[];
  /** What the interviewer works from. Null when this problem has a hint button instead. */
  interview: InterviewNotes | null;
  /** Only for TAs and instructors (solutions.ts). It isn't part of a version: a new one doesn't change what fellows get. */
  solution: Solution | null;
  /** A quiz for in class. It's only out in a section once an instructor opens it there. */
  quiz: boolean;
  /** Only for a set of questions. The key isn't part of a version either. */
  questionSet: QuestionSet | null;
};

export type Starters = Partial<Record<RunnerLanguage, { functionName: string; code: string }>>;
export type DataFile = { name: string; content: string };

/** `notes` is markdown. */
export type Solution = { typescript: string | null; python: string | null; notes: string | null };

export type InterviewNotes = {
  /** What it can share. */
  facts: { question: string; answer: string }[];
  /** Questions that are really the exercise. */
  theirsToDecide: string[];
  closingNote: string;
  closingQuestions: string[];
};

export type ParseResult = { ok: true; problem: ParsedProblem } | { ok: false; errors: string[] };

const FOLDER = /^([a-z0-9-]+)\/week-(\d{2})\/(\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)$/;

// ---------------------------------------------------------------------------
// problem.md: settings between two --- lines, then the text fellows read
// ---------------------------------------------------------------------------

export type DiagramPiecesName = "NONE" | "TABLES" | "ALL" | "SEQUENCE";
const DIAGRAMS = { false: "NONE", tables: "TABLES", true: "ALL", sequence: "SEQUENCE" } as const satisfies Record<string, DiagramPiecesName>;

const yesNo = z.enum(["true", "false"], { error: "Write true or false." }).transform((value) => value === "true");

const settingsSchema = z
  .object({
    title: z.string().min(1).max(120),
    week: z.coerce.number().int().min(1).max(20),
    /** 0 goes before everything that has a number already. */
    position: z.coerce.number().int().min(0).max(20),
    kind: z.enum(HOMEWORK_KINDS),
    /** What fellows draw their answer with: nothing, tables, every piece, or a sequence diagram. */
    diagrams: z.enum(["false", "tables", "true", "sequence"], { error: "Write false, tables, true or sequence." }).transform((value) => DIAGRAMS[value]).default("NONE"),
    hints: yesNo.default(true),
    /** A chat with the interviewer, in place of the hint button. */
    interviewer: yesNo.default(false),
    /** The column heading in the backup sheet, when the title isn't it. */
    sheet: z.string().min(1).max(120).optional(),
    /** Only this section has it. */
    section: z.string().regex(/^[a-z0-9-]+$/).optional(),
    /** Whose homework it is. */
    track: z.enum(["web-dev", "data-science"], { error: "Write web-dev or data-science." }).transform((slug) => (slug === "web-dev" ? "WEB_DEV" : "DATA_SCIENCE")).default("WEB_DEV"),
    /** Part 2 of something: the name of Part 1's folder, without its number. */
    opensAfter: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Write the name of Part 1's folder without its number, like tidy-notes.").optional(),
    /** For project pitches: the name of the folder, without its number, where they wrote about their idea. */
    startsFrom: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Write the name of the folder without its number, like your-idea.").optional(),
    /** For a TOUR item. Its steps are in lib/tours. */
    tour: z.enum(Object.keys(TOUR_FILES) as [keyof typeof TOUR_FILES], { error: "Write platform or team." }).optional(),
    /** Everyone sees it, and it's only required on a team without a project. */
    interviewPrep: yesNo.default(false),
    /** A set of questions for in class. */
    quiz: yesNo.default(false),
    /** The Python packages it needs, as a list. */
    packages: z.array(z.string().regex(PACKAGE, "Write a package by the name you install it with, like pandas.")).max(MAX_PACKAGES).default([]),
  })
  .strict();

type Settings = Record<string, string | string[]>;

function unquote(text: string): string {
  if (/^".*"$/.test(text)) {
    try {
      return JSON.parse(text) as string;
    } catch {
      return text.slice(1, -1);
    }
  }
  return /^'.*'$/.test(text) ? text.slice(1, -1) : text;
}

/** The settings are plain "name: value" lines. A name with nothing after it can have a list of "- value" lines under it. */
export function splitSettings(markdown: string): { settings: Settings; body: string } | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(markdown);
  if (!match) return null;
  const settings: Settings = {};
  let list: string[] | null = null;
  for (const line of match[1]!.split(/\r?\n/)) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const entry = /^\s*-\s+(.+?)\s*$/.exec(line);
    if (entry && list) {
      list.push(unquote(entry[1]!));
      continue;
    }
    const pair = /^([A-Za-z]\w*):(.*)$/.exec(line);
    if (!pair) return null;
    const [, name, rest] = pair as unknown as [string, string, string];
    if (rest.trim() === "") settings[name] = list = [];
    else {
      settings[name] = unquote(rest.trim());
      list = null;
    }
  }
  return { settings, body: match[2]!.trim() };
}

// ---------------------------------------------------------------------------
// staff/hints.md: a neverSay list between two --- lines, then "## Hint 1" to
// "## Hint 4", each with a "**Note:**" and a "**Written hint:**"
// ---------------------------------------------------------------------------

type Hints = { hints: ParsedProblem["hints"]; neverSay: string[] };

export function parseHints(markdown: string): { ok: true; value: Hints } | { ok: false; errors: string[] } {
  const file = splitSettings(markdown);
  if (!file) return { ok: false, errors: ["staff/hints.md needs its neverSay list between two --- lines at the top."] };
  const errors: string[] = [];
  const neverSay = Array.isArray(file.settings.neverSay) ? file.settings.neverSay : [];
  if (neverSay.length === 0) errors.push("staff/hints.md has no neverSay list.");

  const parts = new Map(file.body.split(/^##\s+Hint\s+/m).slice(1).map((part) => [Number.parseInt(part, 10), part]));
  const hints = HINT_TIERS.map((tier) => {
    const [, note = "", writtenHint = ""] = /\*\*Note:\*\*([\s\S]*?)\*\*Written hint:\*\*([\s\S]*)$/.exec(parts.get(tier) ?? "")?.map((text) => text.trim()) ?? [];
    if (!note) errors.push(`Hint ${tier} has no note.`);
    for (const problem of hintProblems(writtenHint, neverSay)) errors.push(`Written hint ${tier}: ${problem}`);
    return { tier, note, writtenHint };
  });
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: { hints, neverSay } };
}

// ---------------------------------------------------------------------------
// staff/facts.md: "## Facts" and "## Theirs to decide", each a list, then
// "## Closing" with a "**Note:**" and two written questions
// ---------------------------------------------------------------------------

/** The items of a markdown list. A line that doesn't start one goes on with the item above it. */
function listItems(markdown = ""): string[] {
  const items: string[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    const start = /^-\s+(.*)$/.exec(line);
    if (start) items.push(start[1]!.trim());
    else if (line.trim() !== "" && items.length > 0) items[items.length - 1] += ` ${line.trim()}`;
  }
  return items;
}

export function parseFacts(markdown: string, neverSay: readonly string[]): { ok: true; value: InterviewNotes } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const parts = new Map(
    markdown
      .split(/^##\s+/m)
      .slice(1)
      .map((part) => {
        const [title = "", ...rest] = part.split(/\r?\n/);
        return [title.trim().toLowerCase(), rest.join("\n")];
      }),
  );

  const facts = listItems(parts.get("facts")).flatMap((item) => {
    const match = /^\*\*(.+?)\*\*\s*(.+)$/.exec(item);
    if (!match) {
      errors.push(`staff/facts.md: write a fact as "- **Question?** Answer.", not "${item}".`);
      return [];
    }
    const fact = { question: match[1]!.trim(), answer: match[2]!.trim() };
    for (const problem of factProblems(fact, neverSay)) errors.push(`staff/facts.md, "${fact.question}": ${problem}`);
    return fact;
  });
  if (facts.length < 2) errors.push("staff/facts.md needs at least two facts under ## Facts.");

  const theirsToDecide = listItems(parts.get("theirs to decide"));
  if (theirsToDecide.length === 0) errors.push("staff/facts.md needs a list under ## Theirs to decide.");

  const [, closingNote = "", ...closingQuestions] =
    /\*\*Note:\*\*([\s\S]*?)\*\*Written question 1:\*\*([\s\S]*?)\*\*Written question 2:\*\*([\s\S]*)$/.exec(parts.get("closing") ?? "")?.map((text) => text.trim()) ?? [];
  if (!closingNote) errors.push("staff/facts.md needs a note and two written questions under ## Closing.");
  closingQuestions.forEach((question, index) => {
    for (const problem of closingProblems(question, neverSay)) errors.push(`staff/facts.md, written question ${index + 1}: ${problem}`);
  });
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: { facts, theirsToDecide, closingNote, closingQuestions } };
}

// ---------------------------------------------------------------------------
// tests.json
// ---------------------------------------------------------------------------

const functionNames = z.object({ typescript: z.string().regex(/^[A-Za-z_$][\w$]*$/), python: z.string().regex(/^[A-Za-z_]\w*$/) });
const testsSchema = z.object({
  function: functionNames,
  params: z.array(z.string().min(1)).max(10),
  tests: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        note: z.string().max(300).optional(),
        input: z.record(z.string(), z.json(), { error: "It needs an input. Tests that build a big input aren't supported yet." }),
        expected: z.json({ error: "It needs an expected answer. Tests that only check the time aren't supported yet." }),
      }),
    )
    .min(3, "A code problem needs at least three tests."),
});

/** Every test gives the function what it takes. */
function checkInputs(name: string, { params, tests }: { params: string[]; tests: RunnerTest[] }, errors: string[]) {
  for (const test of tests) {
    const given = Object.keys(test.input).sort();
    // As JSON, because a name can have a comma in it.
    if (JSON.stringify(given) !== JSON.stringify([...params].sort())) errors.push(`${name}: "${test.name}" gives ${given.join(", ") || "no inputs"}, but the function takes ${params.join(", ")}.`);
  }
}

/** For a question, and for a data science problem. A web dev problem is always in both languages. */
const oneLanguageIsEnough = testsSchema.extend({ function: functionNames.partial() });
const readQuestionTests: ReadTests = (name, text, errors) => {
  const parsed = parseJson(name, text, oneLanguageIsEnough, errors);
  if (parsed) checkInputs(name, parsed, errors);
  return parsed;
};

function parseJson<T>(name: string, text: string, schema: z.ZodType<T>, errors: string[]): T | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    errors.push(`${name} isn't valid JSON: ${(error as Error).message}`);
    return null;
  }
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  for (const issue of result.error.issues) errors.push(`${name}${issue.path.length > 0 ? ` (${issue.path.join(".")})` : ""}: ${issue.message}`);
  return null;
}

/** Default column heading: "W1 Problem 1: The longest name on the list". */
function defaultSheetHeading(kind: HomeworkKindName, week: number, position: number, title: string, quiz: boolean): string {
  if (kind === "ENTRY") return `W${week} Self-advocacy`;
  if (kind === "REPO") return `W${week} Interview Prep Task: ${title}`;
  if (kind === "QUESTIONS") return `W${week} ${quiz ? "Quiz" : "Questions"}: ${title}`;
  if (kind === "PITCH") return `W${week} Project ranking`;
  if (kind === "TOUR") return `W${week} Tour: ${title}`;
  return `W${week} ${kind === "CODE" ? `Problem ${position}` : "Exercise"}: ${title}`;
}

// ---------------------------------------------------------------------------
// The whole folder
// ---------------------------------------------------------------------------

export function parseProblem({ folder, files, starterZip = null }: { starterZip?: Uint8Array | null } & Omit<ProblemFolder, "starterZip">): ParseResult {
  const errors: string[] = [];
  const place = FOLDER.exec(folder);
  if (!place) return { ok: false, errors: [`"${folder}" should look like spring-2027/week-01/01-longest-name.`] };
  const [, semesterSlug, weekText, positionText, slug] = place as unknown as [string, string, string, string, string];

  for (const name of Object.keys(files)) {
    if (!isImportFile(name)) errors.push(`${name} can't be imported.${isDataPath(name) ? " A dataset is a .csv, .tsv, .json or .txt file with a short name in small letters, like data/plants.csv." : isNotebookPath(name) ? ` A notebook is called ${NOTEBOOK}.` : ""}`);
  }

  const problemFile = splitSettings(files["problem.md"] ?? "");
  if (!problemFile) return { ok: false, errors: [...errors, "problem.md needs its settings between two --- lines at the top."] };
  const settings = settingsSchema.safeParse(problemFile.settings);
  if (!settings.success) {
    return { ok: false, errors: [...errors, ...settings.error.issues.map((issue) => `problem.md settings${issue.path.length > 0 ? ` (${issue.path.join(".")})` : ""}: ${issue.message}`)] };
  }
  const { title, week, position, kind, diagrams, hints, interviewer, quiz } = settings.data;
  const helped = kind === "CODE" || kind === "WRITING";
  if (interviewer && !helped) errors.push(`There's nothing to talk about on ${kind === "ENTRY" ? "an" : "a"} ${kind} item.`);
  if (interviewer && !hints) errors.push("The interviewer gives the hints, so it needs hints: true.");
  if (diagrams !== "NONE" && kind !== "WRITING") errors.push("Only a WRITING item can have diagrams.");
  if (week !== Number(weekText)) errors.push(`problem.md says week ${week}, but the folder is week-${weekText}.`);
  if (position !== Number(positionText)) errors.push(`problem.md says position ${position}, but the folder starts with ${positionText}.`);
  if (settings.data.opensAfter === slug) errors.push("It can't open after itself.");
  if (settings.data.startsFrom && kind !== "PITCH") errors.push("Only a PITCH item can start from something else.");
  if ((kind === "TOUR") !== (settings.data.tour !== undefined)) errors.push("A TOUR item needs tour: platform or tour: team, and nothing else has it.");
  if (kind === "TOUR" && settings.data.track !== "WEB_DEV") errors.push("A tour is for web-dev.");
  if (problemFile.body === "") errors.push("problem.md has no text for fellows to read.");

  if (quiz && kind !== "QUESTIONS") errors.push("Only a QUESTIONS item can be a quiz.");
  if (quiz && settings.data.opensAfter) errors.push("An instructor opens a quiz, so it can't open after something else.");
  let questionSet: QuestionSet | null = null;
  if (kind === "QUESTIONS") {
    for (const name of ["starter.ts", "starter.py", "tests.json", "map.json"] as const) if (files[name] !== undefined) errors.push(`${name} is for a code problem. A question's own files go in code/.`);
    const parsed = parseQuestions(files, readQuestionTests);
    if (parsed.ok) questionSet = parsed.value;
    else errors.push(...parsed.errors);
  } else if (Object.keys(files).some((name) => name === "questions.md" || isQuestionFile(name))) errors.push("Only a QUESTIONS item has questions.md and code/.");

  let starters: ParsedProblem["starters"] = null;
  let testParams: string[] = [];
  let tests: RunnerTest[] = [];
  let appMap: Diagram | null = null;

  if (files["map.json"] !== undefined) appMap = parseJson("map.json", files["map.json"], appMapSchema, errors);

  if (kind === "CODE") {
    const webDev = settings.data.track === "WEB_DEV";
    // Data science is in Python, and a notebook's worth of analysis has no app to draw. TypeScript is fine there too, with all its files.
    const both = webDev || ["starter.ts", "staff/solution.ts"].some((name) => files[name] !== undefined);
    for (const name of [...(both ? ["starter.ts"] : []), "starter.py", "tests.json", ...(webDev ? ["map.json"] : [])]) if (!files[name]?.trim()) errors.push(`A code problem needs ${name}.`);
    const parsed = files["tests.json"] ? parseJson("tests.json", files["tests.json"], both ? testsSchema : oneLanguageIsEnough, errors) : null;
    if (parsed) {
      testParams = parsed.params;
      tests = parsed.tests;
      checkInputs("tests.json", parsed, errors);
      const names = parsed.function;
      if (!names.python) errors.push("tests.json needs the name of the function in Python.");
      if (!both && names.typescript) errors.push("tests.json names a function in TypeScript, and there's no starter.ts.");
      if (names.typescript && files["starter.ts"] && !new RegExp(`\\b(function|const|let)\\s+${names.typescript.replace(/\$/g, "\\$")}(?![\\w$])`).test(files["starter.ts"])) errors.push(`starter.ts has no function called ${names.typescript}, which the tests call.`);
      if (names.python && files["starter.py"] && !new RegExp(`^def\\s+${names.python}\\b`, "m").test(files["starter.py"])) errors.push(`starter.py has no function called ${names.python}, which the tests call.`);
      starters = {
        ...(names.typescript ? { typescript: { functionName: names.typescript, code: files["starter.ts"] ?? "" } } : {}),
        ...(names.python ? { python: { functionName: names.python, code: files["starter.py"] ?? "" } } : {}),
      };
    }
  }

  const { packages } = settings.data;
  if (new Set(packages).size !== packages.length) errors.push("The same package is in the list twice.");
  if (packages.length > 0 && kind !== "CODE" && kind !== "WRITING") errors.push("Only a CODE or a WRITING item can need packages.");
  const data = Object.keys(files).filter((name) => DATA_FILE.test(name)).sort().map((name) => ({ name: name.slice("data/".length), content: files[name]! }));
  const sizes = data.map(({ content }) => new TextEncoder().encode(content).length);
  if (data.length > MAX_DATA_FILES) errors.push(`A problem can have ${MAX_DATA_FILES} datasets at most.`);
  if (sizes.some((size) => size > MAX_DATA_FILE) || sizes.reduce((sum, size) => sum + size, 0) > MAX_DATA) errors.push(`A dataset can be ${MAX_DATA_FILE / 1024} KB at most, and all of them ${MAX_DATA / 1024} KB. Link to a bigger one in problem.md.`);
  // The database can't keep the first, and the second is what's left of bytes that aren't text.
  for (const { name, content } of data) if (content.trim() === "" || /[\0\uFFFD]/.test(content)) errors.push(`data/${name} is empty, or it isn't UTF-8 text.`);

  const notebook = files[NOTEBOOK] === undefined ? null : readNotebook(files[NOTEBOOK], errors);
  if (notebook !== null) data.push({ name: NOTEBOOK, content: files[NOTEBOOK]! });

  const hintsOn = hints && helped;
  let staff: Hints = { hints: [], neverSay: [] };
  if (hintsOn) {
    const parsed = parseHints(files["staff/hints.md"] ?? "");
    if (parsed.ok) staff = parsed.value;
    else errors.push(...parsed.errors);
    const seen = [problemFile.body, files["starter.ts"] ?? "", files["starter.py"] ?? "", notebook ?? ""].join("\n");
    for (const hint of staff.hints) {
      if (seen.includes(hint.note) || seen.includes(hint.writtenHint)) errors.push(`Hint ${hint.tier} is repeated in something fellows read.`);
    }
  }

  let interview: InterviewNotes | null = null;
  if (interviewer && hintsOn) {
    const parsed = parseFacts(files["staff/facts.md"] ?? "", staff.neverSay);
    if (parsed.ok) interview = parsed.value;
    else errors.push(...parsed.errors);
    if (interview && `${problemFile.body}\n${notebook ?? ""}`.includes(interview.closingNote)) errors.push("The closing note is repeated in something fellows read.");
  }

  const text = (name: (typeof IMPORT_FILES)[number]) => (files[name]?.trim() ? files[name].trimEnd() : null);
  const solution: Solution = { typescript: text("staff/solution.ts"), python: text("staff/solution.py"), notes: text("staff/solution.md") };
  if (kind !== "CODE" && (solution.typescript || solution.python)) errors.push(kind === "QUESTIONS" ? "The solution of a question goes in staff/code/, in the folder with its number." : "Only a CODE item has a solution in code. Write staff/solution.md for this one.");
  if (Object.values(solution).some((part) => (part?.length ?? 0) > MAX_SOLUTION_CHARS)) errors.push(`A solution file can have ${MAX_SOLUTION_CHARS} characters at most.`);
  // Without the line itself, because this can end up in a log.
  const read = `${problemFile.body}\n${files["starter.ts"] ?? ""}\n${files["starter.py"] ?? ""}`;
  const notes = longLines(solution.notes);
  if (notes.some((line) => read.includes(line) || notebook?.includes(line))) errors.push("A line of staff/solution.md is repeated in something fellows read.");
  // Someone can save the notebook they solved, with only its outputs cleared. What fellows start with is in the solution too.
  if (longLines(solution.python).some((line) => notebook?.includes(line) && !read.includes(line))) errors.push(`A line of staff/solution.py is in ${NOTEBOOK}. If it's not part of the answer, put it in starter.py too.`);

  if (starterZip) {
    if (kind !== "REPO") errors.push(`Only a REPO item starts from ${STARTER_ZIP}.`);
    else if (settings.data.opensAfter) errors.push(`${STARTER_ZIP} goes with the first part. This one goes on with the same code.`);
    else errors.push(...starterZipProblems(starterZip, notes));
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    problem: {
      semesterSlug,
      week,
      position,
      slug,
      kind,
      title,
      prompt: problemFile.body,
      sheetHeading: settings.data.sheet ?? defaultSheetHeading(kind, week, position, title, quiz),
      sectionSlug: settings.data.section ?? null,
      track: settings.data.track,
      opensAfter: settings.data.opensAfter ?? null,
      startsFrom: settings.data.startsFrom ?? null,
      tour: settings.data.tour ? TOUR_FILES[settings.data.tour] : null,
      interviewPrep: settings.data.interviewPrep,
      diagrams,
      hintsOn,
      appMap,
      starters,
      packages,
      data,
      starterZip,
      testParams,
      tests,
      ...staff,
      interview,
      solution: Object.values(solution).some((part) => part !== null) ? solution : null,
      quiz,
      questionSet,
    },
  };
}

/** Parses every folder, and checks that no two share a spot or a name. Nothing is returned unless all of them pass. */
export function parseProblems(folders: ProblemFolder[]): { ok: true; problems: ParsedProblem[] } | { ok: false; errors: Record<string, string[]> } {
  // A Map, because a folder can have any name, "__proto__" too.
  const errors = new Map<string, string[]>();
  const seen: { folder: string; problem: ParsedProblem }[] = [];
  for (const { folder, files, starterZip } of folders) {
    const result = parseProblem({ folder, files, starterZip });
    if (!result.ok) {
      errors.set(folder, result.errors);
      continue;
    }
    const { problem } = result;
    const { semesterSlug, week, position, slug, sectionSlug, track } = problem;
    const inSemester = seen.filter((other) => other.problem.semesterSlug === semesterSlug);
    // Two sections can each have their own problem in the same spot.
    const sameSpot = inSemester.find(({ problem: other }) => other.week === week && other.position === position && other.track === track && (other.sectionSlug === null || sectionSlug === null || other.sectionSlug === sectionSlug));
    const sameName = inSemester.find(({ problem: other }) => other.slug === slug);
    const shares = [
      ...(sameSpot ? [`It shares ${semesterSlug} week ${week} position ${position} with ${sameSpot.folder}.`] : []),
      ...(sameName ? [`It shares ${semesterSlug} name "${slug}" with ${sameName.folder}.`] : []),
    ];
    if (shares.length > 0) errors.set(folder, shares);
    seen.push({ folder, problem });
  }
  return errors.size > 0 ? { ok: false, errors: Object.fromEntries(errors) } : { ok: true, problems: seen.map(({ problem }) => problem) };
}
