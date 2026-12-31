"use client";

import { createContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** How the form in a fold says that something typed isn't saved yet. */
export const SaysUnsaved = createContext<(unsaved: boolean) => void>(() => {});

type Folds = Record<string, boolean>;
const kept = (): Folds => (window.history.state?.noteFolds as Folds | undefined) ?? {};

/**
 * The notes about a team in one week, folded. While it's folded, the line says when something they typed isn't saved yet.
 * What they opened or folded by hand is that way again when they come back with the browser, and never on a new visit: this page can be on a screen in class.
 */
export function NotesFold({ team, text, open, children }: { team: { id: string; name: string }; text: string; /** From the start. */ open: boolean; children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  const [unsaved, setUnsaved] = useState(false);
  useLayoutEffect(() => {
    const before = kept()[team.id];
    if (before !== undefined) box.current!.open = before;
  }, [team.id]);
  const remember = (isOpen: boolean) => window.history.replaceState({ ...window.history.state, noteFolds: { ...kept(), [team.id]: isOpen } }, "");
  return (
    <details ref={box} data-notes="" className="group" open={open} onToggle={(event) => { if (event.target === event.currentTarget) remember(event.currentTarget.open); }}>
      <summary className="w-fit cursor-pointer font-medium text-link underline underline-offset-4">{text}{unsaved && <span className="group-open:hidden">, and yours isn&apos;t saved yet</span>}<span className="sr-only"> of {team.name}</span></summary>
      <div className="mt-4 grid gap-4"><SaysUnsaved value={setUnsaved}>{children}</SaysUnsaved></div>
    </details>
  );
}
