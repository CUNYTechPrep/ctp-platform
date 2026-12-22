// A design answer: one to five drawings, each with a title and what it shows.

import { z } from "zod";

import { MAX_DIAGRAMS, MAX_EXPLANATION_CHARS } from "./design-limits";
import { DIAGRAM_KINDS, DIAGRAM_MAX_BYTES, diagramSchema, type Diagram, type DiagramKind } from "./diagram";
import type { DiagramPiecesName } from "./problem-files";

export type DesignAnswer = { title: string; diagram: Diagram; explanation: string };

export const designAnswersSchema = z
  .array(
    z
      .object({
        title: z.string().max(120),
        diagram: diagramSchema.refine((diagram) => JSON.stringify(diagram).length <= DIAGRAM_MAX_BYTES, "That diagram is too big to save."),
        explanation: z.string().max(MAX_EXPLANATION_CHARS),
      })
      .strict(),
  )
  .max(MAX_DIAGRAMS, `Up to ${MAX_DIAGRAMS} diagrams.`);

/** The kinds of box a fellow can add on this problem. */
export function allowedKinds(pieces: DiagramPiecesName): DiagramKind[] {
  if (pieces === "NONE") return [];
  return pieces === "TABLES" ? ["table"] : DIAGRAM_KINDS.filter((kind) => kind !== "store");
}

/** Whether every box is of a kind this problem allows, and none pretends to be part of an app map. */
export function usesAllowedKinds(answers: DesignAnswer[], pieces: DiagramPiecesName): boolean {
  const allowed = new Set(allowedKinds(pieces));
  return answers.every(({ diagram }) => diagram.nodes.every(({ data }) => allowed.has(data.kind) && !data.youAreHere && !data.alreadyWritten));
}

/** What still has to be done before the drawings can be turned in, or null. */
export function unfinishedDiagram(answers: DesignAnswer[]): string | null {
  for (const [index, { diagram, explanation }] of answers.entries()) {
    const name = answers.length === 1 ? "your diagram" : `diagram ${index + 1}`;
    if (diagram.nodes.length === 0) return `There's nothing in ${name} yet. Draw something, or remove it.`;
    if (explanation.trim() === "") return `Write what ${name} shows before you turn it in.`;
  }
  return null;
}
