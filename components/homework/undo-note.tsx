import { Undo2 } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Says what just happened, for a screen reader. After a removal everyone sees it, with a button that puts it back. */
export function UndoNote({ said, about, onUndo }: { said: string; /** What Undo puts back, for a screen reader. */ about?: string; /** Null when there's nothing to put back. */ onUndo: (() => void) | null }) {
  return (
    <div role="status" className={onUndo ? "flex flex-wrap items-center gap-2 text-sm break-words" : "sr-only"}>
      {said}
      {onUndo && (
        <Button type="button" size="sm" variant="outline" onClick={onUndo}>
          <Undo2 aria-hidden="true" /> Undo{about && <span className="sr-only"> removing {about}</span>}
        </Button>
      )}
    </div>
  );
}
