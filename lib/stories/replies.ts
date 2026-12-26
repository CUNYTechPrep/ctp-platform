// Written replies for the examples that would ask Claude on the platform.

import type { AskToDraw } from "@/components/homework/describe-drawing";
import { applyChanges, type TableChange } from "@/lib/homework/table-changes";

/** Gives the first of these that still changes the drawing, whatever was typed. */
export const drawsInTurn = (steps: TableChange[][], leftOut = false): AskToDraw => async (_text, diagram) => {
  const changes = steps.find((step) => applyChanges(diagram, step) !== diagram);
  return changes ? { changes, leftOut } : { problem: "This example has no more replies. Press Undo, or remove something under Palette, and ask again." };
};
