"use client";

import { CircleAlert, CloudCheck, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { SaveState } from "@/lib/homework/draft-saver";
import { cn } from "@/lib/utils";

/** "loading" is before the page can save, so before anyone can type. */
type Shown = SaveState | "loading";

const QUIET: Partial<Record<Shown, string>> = { loading: "One moment. You can start once this has loaded.", idle: "Saves as you go", saving: "Saving…", saved: "Saved" };
const LOUD: Partial<Record<Shown, string>> = {
  retrying: "Can't save right now. Keep this page open and it'll keep trying.",
  stale: "You changed this somewhere else, maybe in another tab. Copy anything you need from here, then reload.",
  closed: "This is turned in and past due, so it can't change anymore.",
  gone: "This homework isn't open to you anymore, so this isn't saving. Copy your work before you leave this page.",
  "signed-out": "You're signed out, or signed in as someone else, so this isn't saving. Copy your work, then reload.",
  refused: "This can't be saved the way it is. Copy your work, then reload the page.",
};

/** The same, when this browser has what isn't saved. */
const KEPT: Partial<Record<Shown, string>> = {
  retrying: "Can't save to CTP right now, so your work is kept in this browser. It'll keep trying.",
  stale: "You changed this somewhere else, maybe in another tab. Your work is kept in this browser. Reload, and pick the one to keep.",
  "signed-out": "You're signed out, or signed in as someone else, so this isn't saving. Your work is kept in this browser. Sign in as yourself and open this page again to save it.",
};

/** Whether the work on the page is saved. While it isn't, this stays at the bottom of the screen, as long as the work is on it. `why` is the server's reason for refusing it, which knows more than we do here. */
export function SaveNote({ state: now, why: reason, kept = false }: { state: Shown; why?: string; kept?: boolean }) {
  // Another try after a problem doesn't end it, so the note doesn't come and go with each one.
  const [last, setLast] = useState({ state: now, why: reason });
  if (now !== "saving" && (now !== last.state || reason !== last.why)) setLast({ state: now, why: reason });
  const { state, why } = now === "saving" && LOUD[last.state] ? last : { state: now, why: reason };
  const problem = (state === "refused" && why) || (kept && KEPT[state]) || LOUD[state];
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!problem || !box.current) return;
    const page = document.documentElement;
    // The browser then keeps the cursor above the note while they type. The code box reads it too. On a narrower screen the note is taller.
    const makeRoom = () => {
      if (box.current) page.style.scrollPaddingBottom = `${box.current.offsetHeight + 8}px`;
    };
    makeRoom();
    const size = new ResizeObserver(makeRoom);
    size.observe(box.current);
    const uncover = () => {
      // Not after a click on a button, which would move away from under the mouse.
      const focused = document.querySelector(":focus-visible");
      const [at, top] = [focused?.getBoundingClientRect(), box.current?.getBoundingClientRect().top ?? 0];
      // Something as tall as the screen can't fit above it. There the next key moves the page to the cursor.
      if (focused && at && at.bottom > top && at.height < top / 2) focused.scrollIntoView({ block: "nearest" });
    };
    uncover();
    document.addEventListener("focusin", uncover);
    return () => {
      size.disconnect();
      page.style.removeProperty("scroll-padding-bottom");
      document.removeEventListener("focusin", uncover);
    };
  }, [problem]);
  return (
    <div ref={box} role="status" data-testid="save-note" className={cn("text-sm", problem && "sticky bottom-0 z-10 rounded-lg border border-destructive bg-card p-3 shadow-lg")}>
      {problem ? (
        <span className="flex flex-wrap items-center gap-2 text-destructive">
          <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 basis-48">{problem}</span>
          {(state === "stale" || state === "signed-out") && (
            <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
              Reload
            </Button>
          )}
        </span>
      ) : (
        <span className="flex items-center gap-2 text-muted-foreground">
          {state === "saving" || state === "loading" ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <CloudCheck className="size-4" aria-hidden="true" />}
          {QUIET[state]}
        </span>
      )}
    </div>
  );
}
