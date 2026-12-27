// The JSON behind an app map (and, from Week 2, a fellow's own drawing): React
// Flow's nodes and edges, with only the fields we use. Checked on the way in,
// so a page never has to doubt what it draws.

import { z } from "zod";

import { MAX_ARROWS, MAX_PIECES } from "./design-limits";
import { DIAGRAM_TYPES } from "./diagram-types";

export const DIAGRAM_MAX_BYTES = 100_000;

const id = z.string().min(1).max(100);
const label = z.string().trim().min(1, "Every box needs a name.").max(80);

/** Every kind of box. "store" is stored data on an app map, and nobody picks it by hand. */
export const DIAGRAM_KINDS = ["box", "browser", "server", "database", "cache", "queue", "load-balancer", "file-storage", "outside-service", "table", "store"] as const;
export type DiagramKind = (typeof DIAGRAM_KINDS)[number];

const nodeSchema = z.object({
  id,
  position: z.object({ x: z.number().finite(), y: z.number().finite() }),
  data: z.object({
    label,
    kind: z.enum(DIAGRAM_KINDS),
    columns: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
    /** The columns of a table's primary key. More than one is one key made of all of them. */
    keys: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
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
  /** The column an arrow leaves from and the one it points at, between two tables. Without one, that end is on the whole table. */
  sourceColumn: z.string().trim().min(1).max(80).optional(),
  targetColumn: z.string().trim().min(1).max(80).optional(),
  bothWays: z.boolean().optional(),
  /** An answer coming back, in a sequence. */
  reply: z.boolean().optional(),
  label: z.string().trim().max(80).optional(),
});

/** Unknown fields are dropped, so sizes and styles never reach the database. */
export const diagramSchema = z
  .object({ /** What a fellow draws. An app map has none. */ type: z.enum(DIAGRAM_TYPES).optional(), nodes: z.array(nodeSchema).max(MAX_PIECES), edges: z.array(edgeSchema).max(MAX_ARROWS) })
  .superRefine((diagram, context) => {
    const ids = new Set<string>();
    for (const node of diagram.nodes) {
      if (ids.has(node.id)) context.addIssue({ code: "custom", message: `Two boxes share the id "${node.id}".` });
      ids.add(node.id);
    }
    const arrows = new Set<string>();
    for (const edge of diagram.edges) {
      if (arrows.has(edge.id)) context.addIssue({ code: "custom", message: `Two arrows share the id "${edge.id}".` });
      arrows.add(edge.id);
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
