import { AppWindow, Cloud, Database, FileStack, Layers, Server, Split, Square, Table, Zap, type LucideIcon } from "lucide-react";

import type { DiagramKind } from "./diagram";

/** The shapes people draw on a whiteboard. diagram-node.tsx draws them. */
export type Shape = "box" | "cylinder" | "window" | "pipe" | "pages" | "cloud" | "table";
type Piece = { label: string; icon: LucideIcon; shape: Shape };

/** What each kind of box is called, and how it looks. */
export const PIECES: Record<DiagramKind, Piece> = {
  box: { label: "Box", icon: Square, shape: "box" },
  browser: { label: "Browser", icon: AppWindow, shape: "window" },
  server: { label: "Server", icon: Server, shape: "box" },
  database: { label: "Database", icon: Database, shape: "cylinder" },
  cache: { label: "Cache", icon: Zap, shape: "box" },
  queue: { label: "Queue", icon: Layers, shape: "pipe" },
  "load-balancer": { label: "Load balancer", icon: Split, shape: "box" },
  "file-storage": { label: "File storage", icon: FileStack, shape: "pages" },
  "outside-service": { label: "Outside service", icon: Cloud, shape: "cloud" },
  table: { label: "Table", icon: Table, shape: "table" },
  store: { label: "Stored data", icon: Database, shape: "cylinder" },
};
