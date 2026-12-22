import { CircleAlert, CloudCheck, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { SaveState } from "@/lib/homework/draft-saver";

const QUIET: Partial<Record<SaveState, string>> = { idle: "Saves as you go", saving: "Saving…", saved: "Saved" };
const LOUD: Partial<Record<SaveState, string>> = {
  retrying: "Can't save right now. Keep this page open and it'll keep trying.",
  stale: "You changed this somewhere else, maybe in another tab. Copy anything you need from here, then reload.",
  closed: "This is turned in and past due, so it can't change anymore.",
  "signed-out": "You're signed out, or signed in as someone else, so this isn't saving. Copy your work, then reload.",
  refused: "That's too long to save. Shorten it and it'll save again.",
};

/** Whether the work on the page is saved. */
export function SaveNote({ state }: { state: SaveState }) {
  const problem = LOUD[state];
  return (
    <div role="status" data-testid="save-note" className="text-sm">
      {problem ? (
        <span className="flex flex-wrap items-center gap-2 text-destructive">
          <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
          {problem}
          {(state === "stale" || state === "signed-out") && (
            <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
              Reload
            </Button>
          )}
        </span>
      ) : (
        <span className="flex items-center gap-2 text-muted-foreground">
          {state === "saving" ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <CloudCheck className="size-4" aria-hidden="true" />}
          {QUIET[state]}
        </span>
      )}
    </div>
  );
}
