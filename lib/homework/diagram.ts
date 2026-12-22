// The JSON behind an app map (and, from Week 2, a fellow's own drawing): React
// Flow's nodes and edges, with only the fields we use. Checked on the way in,
// so a page never has to doubt what it draws.

import { z } from "zod";

export const DIAGRAM_MAX_BYTES = 100_000;

const id = z.string().min(1).max(100);
const label = z.string().trim().min(1, "Every box needs a name.").max(80);

const nodeSchema = z.object({
  id,
  position: z.object({ x: z.number().finite(), y: z.number().finite() }),
  data: z.object({
    label,
    kind: z.enum(["box", "store", "table"]),
    columns: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
    /** The part the fellow writes, on an app map. */
    youAreHere: z.boolean().optional(),
    /** A part that is already in the code they start from. */
    alreadyWritten: z.boolean().optional(),
  }),
});

const edgeSchema = z.object({
  id,
  source: id,
  target: id,
  bothWays: z.boolean().optional(),
  label: z.string().trim().max(80).optional(),
});

/** Unknown fields are dropped, so sizes and styles never reach the database. */
export const diagramSchema = z
  .object({ nodes: z.array(nodeSchema).max(60), edges: z.array(edgeSchema).max(120) })
  .superRefine((diagram, context) => {
    const ids = new Set<string>();
    for (const node of diagram.nodes) {
      if (ids.has(node.id)) context.addIssue({ code: "custom", message: `Two boxes share the id "${node.id}".` });
      ids.add(node.id);
    }
    for (const edge of diagram.edges) {
      for (const end of [edge.source, edge.target]) {
        if (!ids.has(end)) context.addIssue({ code: "custom", message: `The arrow "${edge.id}" points at "${end}", which isn't a box.` });
      }
    }
  });

export type Diagram = z.infer<typeof diagramSchema>;

/** A map has exactly one box marked "You are here". */
export const appMapSchema = diagramSchema.refine((map) => map.nodes.filter((node) => node.data.youAreHere).length === 1, {
  message: 'Exactly one box must be marked "You are here".',
});

export type DiagramText = { parts: string[]; arrows: string[]; youAreHere: string | null };

/** The same diagram as short lists, for screen readers (and later for hints). */
export function diagramToText(diagram: Diagram): DiagramText {
  const name = (nodeId: string) => diagram.nodes.find((node) => node.id === nodeId)?.data.label ?? nodeId;
  return {
    parts: diagram.nodes.map(({ data }) => {
      const kind = data.kind === "store" ? " (stored data)" : data.kind === "table" ? ` (table: ${(data.columns ?? []).join(", ") || "no columns yet"})` : "";
      return `${data.label}${kind}${data.alreadyWritten ? ", already written" : ""}`;
    }),
    arrows: diagram.edges.map((edge) => {
      const line = edge.bothWays ? `${name(edge.source)} and ${name(edge.target)}, both ways` : `${name(edge.source)} to ${name(edge.target)}`;
      return edge.label ? `${line}: ${edge.label}` : line;
    }),
    youAreHere: diagram.nodes.find((node) => node.data.youAreHere)?.data.label ?? null,
  };
}
