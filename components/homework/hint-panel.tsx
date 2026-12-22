"use client";

import { Lightbulb } from "lucide-react";
import { useState } from "react";

import { InlineCode } from "@/components/homework/inline-code";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HintBlock, HintState } from "@/lib/homework/hints";

export const HINT_ABOUT = ["A question about what you wrote", "The idea to look at", "A case your work doesn't handle yet", "A small example to work by hand"];

export const WHY_NO_HINT: Record<HintBlock, string> = {
  empty: "Write down what you'd try first, even if it's wrong. Then ask.",
  locked: "Give it another try first. The next hint opens once you change something.",
  limit: "That's all the hints for today. They come back tomorrow, so ask again then.",
  done: "That's all four. Work the last one through on paper, then come back to your answer.",
  closed: "This is turned in, so there are no more hints on it.",
};

export type AskForHint = () => Promise<HintState | null>;

/** Four hints in order. Each one asks something and never gives the answer. */
export function HintPanel({ state, toClaude, changed, onAsk }: { state: HintState; /** Whether asking sends their work to Claude, which the panel then says. */ toClaude: boolean; /** They changed their work since the last answer from the server. */ changed: boolean; onAsk: AskForHint }) {
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const { hints } = state;
  // The server has the last word. This only opens the button again after a change.
  const block = changed && (state.block === "empty" || state.block === "locked") ? null : state.block;

  async function ask() {
    setAsking(true);
    setFailed(false);
    setFailed((await onAsk()) === null);
    setAsking(false);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Lightbulb className="size-5 text-primary" aria-hidden="true" /> Hints
        </CardTitle>
        <CardDescription>There are four, one at a time. Try the problem again after each one.{toClaude && " Hints send your work to Claude the way you wrote it. Your account isn't sent."}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <ol className="grid gap-3 empty:hidden" aria-live="polite" aria-label="Hints so far">
          {hints.map(({ tier, text }) => (
            <li key={tier} className="grid gap-1 rounded-md bg-accent p-3 text-accent-foreground">
              <span className="text-xs font-semibold">
                Hint {tier} of 4: {HINT_ABOUT[tier - 1]}
              </span>
              <p>
                <InlineCode>{text}</InlineCode>
              </p>
            </li>
          ))}
        </ol>
        {block && <p className="text-sm text-muted-foreground">{WHY_NO_HINT[block]}</p>}
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            That didn&apos;t work. Check that your work is saved, then ask again.
          </p>
        )}
        {block !== "done" && block !== "closed" && (
          <Button variant="outline" className="w-fit" onClick={ask} // The page may still be open tomorrow, so the limit leaves it on.
            disabled={(block !== null && block !== "limit") || asking}>
            {asking ? "One moment…" : hints.length === 0 ? "Get a hint" : `Get hint ${hints.length + 1}`}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
