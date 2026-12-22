import { AppWindow, Cloud, Database, FileStack, Layers, Server, Split, Square, Table, Zap, type LucideIcon } from "lucide-react";

import type { DiagramKind } from "./diagram";

type Piece = { label: string; icon: LucideIcon; shape: "box" | "cylinder" | "table" };

/** What each kind of box is called, and how it looks. */
export const PIECES: Record<DiagramKind, Piece> = {
  box: { label: "Box", icon: Square, shape: "box" },
  browser: { label: "Browser", icon: AppWindow, shape: "box" },
  server: { label: "Server", icon: Server, shape: "box" },
  database: { label: "Database", icon: Database, shape: "cylinder" },
  cache: { label: "Cache", icon: Zap, shape: "box" },
  queue: { label: "Queue", icon: Layers, shape: "box" },
  "load-balancer": { label: "Load balancer", icon: Split, shape: "box" },
  "file-storage": { label: "File storage", icon: FileStack, shape: "box" },
  "outside-service": { label: "Outside service", icon: Cloud, shape: "box" },
  table: { label: "Table", icon: Table, shape: "table" },
  store: { label: "Stored data", icon: Database, shape: "cylinder" },
};
