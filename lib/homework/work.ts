// Questions about a piece of work that saving, hints and turning in all ask.

import { createHash } from "node:crypto";

import type { CodeLanguage } from "../../generated/prisma/enums";
import type { Prisma } from "../../generated/prisma/client";
import type { RunnerLanguage } from "../runner/protocol";
import type { DesignAnswer } from "./design-answers";
import type { Diagram } from "./diagram";
import { ownType, typeOf } from "./diagram-types";
import { isEmptyEntry, toClaims, type Claims } from "./entry";
import { toRunner } from "./languages";
import type { DiagramPiecesName, HomeworkKindName } from "./problem-files";
import { answeredCount, toReplies, type Question, type Replies } from "./questions";

export type Work = { body: string; claims: Claims; language: RunnerLanguage | null; drafts: Partial<Record<RunnerLanguage, string>>; answers: DesignAnswer[]; /** For a set of questions. */ replies?: Replies };
export type Starters = Partial<Record<RunnerLanguage, string>>;

/** The columns of a submission that make up its work. */
export const workSelect = {
  body: true,
  claims: true,
  replies: true,
  language: true,
  codeDrafts: { select: { language: true, code: true } },
  designAnswers: { orderBy: { position: "asc" }, select: { title: true, diagram: true, explanation: true } },
} as const satisfies Prisma.SubmissionSelect;

type WorkRow = Prisma.SubmissionGetPayload<{ select: typeof workSelect }>;

export const byLanguage = (rows: { language: CodeLanguage; code: string }[]): Starters => Object.fromEntries(rows.map(({ language, code }) => [toRunner(language), code]));

/** `diagrams` is how the exercise is drawn, for a diagram that has no type of its own. */
export function toWork(row: WorkRow | null | undefined, diagrams: DiagramPiecesName): Work & { replies: Replies } {
  const own = ownType(diagrams);
  return {
    body: row?.body ?? "",
    claims: toClaims(row?.claims),
    replies: toReplies(row?.replies),
    language: row?.language ? toRunner(row.language) : null,
    drafts: byLanguage(row?.codeDrafts ?? []),
    answers: (row?.designAnswers ?? []).map(({ title, diagram, explanation }) => ({ title, diagram: own ? { ...(diagram as Diagram), type: typeOf(diagram as Diagram, own) } : (diagram as Diagram), explanation })),
  };
}

const squeeze = (text: string) => text.replace(/\s+/g, "");

/** Nothing of their own yet: an empty box, an empty drawing, or code that is still the code they started with. */
export function isUntouched({ kind, diagrams, questions = [] }: { kind: HomeworkKindName; diagrams: DiagramPiecesName; /** Of the version they work on. */ questions?: Question[] }, work: Work, starters: Starters): boolean {
  if (kind === "TICK") return false;
  // A pitch or a vote turns itself in (lib/pitches), so there's never something here to turn in.
  // So does a tour (lib/tours).
  if (kind === "PITCH" || kind === "TOUR") return true;
  if (diagrams !== "NONE") return work.answers.every(({ diagram, explanation }) => diagram.nodes.length === 0 && squeeze(explanation) === "");
  if (kind === "QUESTIONS") return answeredCount(questions, work.replies ?? {}) === 0;
  if (kind === "ENTRY") return isEmptyEntry(work.claims);
  if (kind === "WRITING" || kind === "REPO") return squeeze(work.body) === "";
  const code = squeeze((work.language && work.drafts[work.language]) || "");
  return code === "" || code === squeeze((work.language && starters[work.language]) || "");
}

/** What a drawing says, without where its boxes sit. */
const shapeOf = ({ nodes, edges }: Diagram) => [
  nodes.map(({ id, data }) => [id, data.kind, squeeze(data.label), (data.columns ?? []).map(squeeze), ...(data.keys?.length ? [data.keys.map(squeeze)] : [])]),
  // Only when there are some, like the keys above, so older drawings keep the hash they had.
  edges.map(({ source, target, sourceColumn, targetColumn, bothWays, label }) => [source, target, Boolean(bothWays), squeeze(label ?? ""), ...(sourceColumn || targetColumn ? [squeeze(sourceColumn ?? ""), squeeze(targetColumn ?? "")] : [])]),
];

/** Changes when the work does. Spaces, and dragging a box somewhere else, don't count, so they don't open the next hint. */
export function workHash({ body, drafts, answers }: Work): string {
  const drawn = answers.map(({ title, diagram, explanation }) => [squeeze(title), shapeOf(diagram), squeeze(explanation)]);
  return createHash("sha256").update(JSON.stringify([squeeze(body), squeeze(drafts.typescript ?? ""), squeeze(drafts.python ?? ""), ...(drawn.length > 0 ? [drawn] : [])])).digest("hex");
}
