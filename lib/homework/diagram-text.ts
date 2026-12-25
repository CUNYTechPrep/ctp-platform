// A diagram in words. Apart from diagram.ts, so the page gets it without the checking code.

import type { Diagram } from "./diagram";

export type DiagramText = { parts: string[]; arrows: string[]; youAreHere: string | null };

/** The same diagram as short lists, for screen readers (and later for hints). */
export function diagramToText(diagram: Diagram): DiagramText {
  const name = (nodeId: string) => diagram.nodes.find((node) => node.id === nodeId)?.data.label ?? nodeId;
  const end = (nodeId: string, column?: string) => (column ? `${name(nodeId)}.${column}` : name(nodeId));
  return {
    parts: diagram.nodes.map(({ data }) => {
      const kind =
        data.kind === "box" ? "" : data.kind === "store" ? " (stored data)" : data.kind === "table" ? ` (table: ${(data.columns ?? []).join(", ") || "no columns yet"})` : ` (${data.kind.replaceAll("-", " ")})`;
      return `${data.label}${kind}${data.alreadyWritten ? ", already written" : ""}`;
    }),
    arrows: diagram.edges.map((edge) => {
      const [from, to] = [end(edge.source, edge.sourceColumn), end(edge.target, edge.targetColumn)];
      const line = edge.bothWays ? `${from} and ${to}, both ways` : `${from} to ${to}`;
      return edge.label ? `${line}: ${edge.label}` : line;
    }),
    youAreHere: diagram.nodes.find((node) => node.data.youAreHere)?.data.label ?? null,
  };
}
