"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { formatClassTime } from "@/lib/homework/weeks";
import { formKeeper, readForm, sameWords, type KeptForm } from "@/lib/pitches/kept-form";

type Found<Boxes> = { is: "back" | "older"; kept: KeptForm<Boxes> };

/**
 * Keeps what's in a form in this browser until it's saved, and puts it back when they come back. What was typed before
 * a newer save waits for them to say, because using it would go over that save. `box` says so, and `looked` is true once this browser was asked.
 */
export function useKeptForm<Boxes>({ name, until, schema, saved, now, from, use, on = true, isBack = (when) => `We put back what you typed here on ${when}. It isn't saved yet.` }: { name: string; /** When rankings close. */ until: string | null; schema: z.ZodType<Boxes>; saved: Boxes; now: Boxes; /** The save the form builds on. */ from: string | null; use: (boxes: Boxes) => void; /** False while nobody can save it. Then it stays where it is. */ on?: boolean; /** What it says when it's in the boxes again. */ isBack?: (when: string) => string }): { box: ReactNode; looked: boolean } {
  const [keeper] = useState(() => formKeeper(name));
  const [found, setFound] = useState<Found<Boxes> | null>(null);
  const [looked, setLooked] = useState(false);
  /** The copy they came back to. It keeps its date for as long as nothing else is typed. */
  const cameBackTo = useRef<string | null>(null);
  // Only as the form opens. After that, what's kept is what's in it.
  const [first] = useState({ schema, saved, from, until, use });
  // Before they see the page, so what they filled in on the step before isn't missing for a moment.
  useLayoutEffect(() => {
    if (!on) return;
    setLooked(true);
    const kept = readForm(keeper.read(), first.schema, new Date());
    if (!kept || sameWords(kept.boxes, first.saved)) return keeper.drop();
    // Votes can be open longer now. It keeps its own date.
    if (kept.until !== first.until) keeper.keep({ ...kept, until: first.until });
    if (kept.from !== first.from) return setFound({ is: "older", kept });
    cameBackTo.current = JSON.stringify(kept.boxes);
    first.use(kept.boxes);
    setFound({ is: "back", kept });
  }, [keeper, first, on]);

  const [text, clean] = [JSON.stringify(now), JSON.stringify(saved)];
  const last = useRef(`${text} ${clean}`);
  useEffect(() => {
    // Only a change or a save, and not that the form opened.
    if (!on || last.current === `${text} ${clean}`) return;
    last.current = `${text} ${clean}`;
    if (text === cameBackTo.current && text !== clean) return;
    cameBackTo.current = null;
    if (text !== clean) return keeper.keep({ at: new Date().toISOString(), from, until, boxes: JSON.parse(text) as unknown });
    keeper.drop();
    setFound((is) => (is?.is === "back" ? null : is));
  }, [keeper, text, clean, from, until, on]);

  if (!found || !on) return { box: null, looked };
  const when = formatClassTime(new Date(found.kept.at));
  const box = (
    <div className="grid justify-items-start gap-2 rounded-lg border border-border bg-muted px-4 py-3 text-sm">
      <p role="status">{found.is === "back" ? isBack(when) : `This browser still has something you typed on ${when}, from before the version that's saved now.`}</p>
      <div className="flex flex-wrap gap-2">
        {found.is === "older" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              use(found.kept.boxes);
              setFound({ ...found, is: "back" });
            }}
          >
            Look at what I typed
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            // Next to an older copy they can have typed something new already, and that one stays.
            if (found.is === "back" || text === clean) keeper.drop();
            if (found.is === "back") use(saved);
            setFound(null);
          }}
        >
          {found.is === "older" ? "Delete it" : first.from === null ? "Start over" : "Go back to what's saved"}
        </Button>
      </div>
    </div>
  );
  return { box, looked };
}
