// What a diagram is for: tables, or the pieces of a system. A design exercise has a type of its own, and a
// fellow can pick another one for each diagram. No server code, so the page can use it.

import type { DiagramKind } from "./diagram";
import type { DiagramPiecesName } from "./problem-files";
import { PIECE_KINDS } from "./table-changes";

export const DIAGRAM_TYPES = ["tables", "system"] as const;
export type DiagramType = (typeof DIAGRAM_TYPES)[number];

export const DIAGRAM_TYPE_LABELS: Record<DiagramType, string> = { tables: "Tables", system: "System" };

/** The pieces for each type, in the order of the buttons. A drawing of a system can have tables too. */
const KINDS: Record<DiagramType, DiagramKind[]> = { tables: ["table"], system: [...PIECE_KINDS, "table"] };
export const kindsOf = (type: DiagramType): DiagramKind[] => KINDS[type];

/** The exercise's own type, which its first diagram has. Null when the answer isn't drawn. */
export const ownType = (pieces: DiagramPiecesName): DiagramType | null => (pieces === "NONE" ? null : pieces === "TABLES" ? "tables" : "system");

/** A diagram from before they could pick has the type of its exercise. */
export const typeOf = ({ type }: { type?: DiagramType }, own: DiagramType): DiagramType => type ?? own;
