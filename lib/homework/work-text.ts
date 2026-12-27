// A problem and a fellow's work in words, for Haiku to read. Nothing from their
// account goes along: no name, email or GitHub login. What they typed goes as it
// is. A drawing goes as a list, because the raw one is mostly positions.

import type { DesignAnswer } from "./design-answers";
import type { Diagram } from "./diagram";
import { columnsInWords, diagramToText } from "./diagram-text";
import type { Work } from "./work";

/** Far more than any answer needs. */
const MAX_WORK_CHARS = 12_000;

const isTable = (node: Diagram["nodes"][number]) => node.data.kind === "table";

/** "Boxes: ...", "- API to Cache: looks it up", "Not connected: ...", then the explanation. */
function describeAnswer({ title, diagram, explanation }: DesignAnswer, index: number): string {
  const { parts, arrows } = diagramToText(diagram);
  const sequence = diagram.type === "sequence";
  const boxes = diagramToText({ nodes: diagram.nodes.filter((node) => !isTable(node)), edges: [] }).parts;
  const joined = new Set(diagram.edges.flatMap(({ source, target }) => [source, target]));
  const alone = diagram.nodes.length > 1 ? diagram.nodes.filter(({ id }) => !joined.has(id)).map(({ data }) => data.label) : [];
  return [
    `Diagram ${index + 1}${diagram.type ? ` (${diagram.type})` : ""}${title.trim() ? `: ${title.trim()}` : ""}`,
    ...(sequence && parts.length > 0 ? [`Taking part, from left to right: ${parts.join(", ")}`, "What happens, in order:"] : []),
    ...(!sequence && boxes.length > 0 ? [`Boxes: ${boxes.join(", ")}`] : []),
    ...diagram.nodes.filter(isTable).map(({ data }) => `Table ${data.label}: ${columnsInWords(data)}`),
    ...arrows.map((arrow) => `- ${arrow}`),
    ...(alone.length > 0 ? [`Not connected: ${alone.join(", ")}`] : []),
    ...(diagram.nodes.length === 0 ? ["Nothing drawn yet."] : []),
    `Explanation: ${explanation.trim() || "none yet"}`,
  ].join("\n");
}

/** The work as text. Null when there isn't any. */
export function describeWork({ body, language, drafts, answers }: Work): string | null {
  const text = answers.length > 0 ? answers.map(describeAnswer).join("\n\n") : language ? (drafts[language] ?? "") : body;
  if (text.trim() === "") return null;
  return text.length > MAX_WORK_CHARS ? `${text.slice(0, MAX_WORK_CHARS)}\n[The rest is cut off here.]` : text;
}

/** Only what they wrote themselves, without the words we put around a drawing. A quote has to come from here. */
export const wordsIn = ({ body, language, drafts, answers }: Work): string[] =>
  answers.length > 0
    ? answers.flatMap(({ title, explanation, diagram }) => [title, explanation, ...diagram.nodes.flatMap(({ data }) => [data.label, ...(data.columns ?? [])]), ...diagram.edges.flatMap(({ label }) => (typeof label === "string" ? [label] : []))])
    : [language ? (drafts[language] ?? "") : body];

/** An app map as one line for each part and arrow. */
export function describeMap(map: Diagram): string {
  const { parts, arrows, youAreHere } = diagramToText(map);
  return [`Parts: ${parts.join(", ")}`, ...arrows.map((arrow) => `- ${arrow}`), ...(youAreHere ? [`The part they write: ${youAreHere}`] : [])].join("\n");
}

/** What a fellow wrote, between two tags. They can't close the tag early, so it always reads as theirs. */
export function theirWords(tag: string, text: string): string {
  return `<${tag}>\n${text.replaceAll(new RegExp(`<(\\s*/?\\s*${tag})`, "gi"), "‹$1")}\n</${tag}>`;
}
