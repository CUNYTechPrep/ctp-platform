// What a diagram is for: tables, the pieces of a system, or a sequence of what happens. A design exercise has a type of its own, and a
// fellow can pick another one for each diagram. No server code, so the page can use it.

import type { DiagramKind } from "./diagram";
import type { DiagramPiecesName } from "./problem-files";
import { PIECE_KINDS } from "./table-changes";

export const DIAGRAM_TYPES = ["tables", "system", "sequence"] as const;
export type DiagramType = (typeof DIAGRAM_TYPES)[number];

export const DIAGRAM_TYPE_LABELS: Record<DiagramType, string> = { tables: "Database", system: "System", sequence: "Sequence" };

/** The pieces for each type, in the order of the buttons. A drawing of a system can have tables too, and whoever takes part in a sequence only has a name. */
const KINDS: Record<DiagramType, DiagramKind[]> = { tables: ["table"], system: [...PIECE_KINDS, "table"], sequence: ["box"] };
export const kindsOf = (type: DiagramType): DiagramKind[] => KINDS[type];

const OWN: Record<DiagramPiecesName, DiagramType | null> = { NONE: null, TABLES: "tables", ALL: "system", SEQUENCE: "sequence" };
/** The exercise's own type, which its first diagram has. Null when the answer isn't drawn. */
export const ownType = (pieces: DiagramPiecesName): DiagramType | null => OWN[pieces];

/** A diagram from before they could pick has the type of its exercise. */
export const typeOf = ({ type }: { type?: DiagramType }, own: DiagramType): DiagramType => type ?? own;
