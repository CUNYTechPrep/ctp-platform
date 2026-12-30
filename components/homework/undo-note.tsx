import { Undo2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Says what just happened, for a screen reader. After a removal everyone sees it, with a button that puts it back. */
export function UndoNote({ said, about, inSight = false, onUndo }: { said: string; /** What Undo puts back, for a screen reader. */ about?: string; /** Stays at the bottom of the screen while the end of the editor is further down. */ inSight?: boolean; /** Null when there's nothing to put back. */ onUndo: (() => void) | null }) {
  return (
    <div role="status" className={onUndo ? cn("flex flex-wrap items-center gap-2 text-sm break-words", inSight && "sticky bottom-0 z-10 rounded-lg border border-border bg-card p-3 shadow-lg") : "sr-only"}>
      {said}
      {onUndo && (
        <Button type="button" size="sm" variant="outline" onClick={onUndo}>
          <Undo2 aria-hidden="true" /> Undo{about && <span className="sr-only"> removing {about}</span>}
        </Button>
      )}
    </div>
  );
}
