"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { onSignedOut } from "@/lib/auth/signed-out";
import { draftKey, readDraft } from "@/lib/team-notes/drafts";

const never = () => () => {};
const kept = (key: string) => {
  try {
    return readDraft(localStorage.getItem(key)) !== null;
  } catch {
    return false;
  }
};
const opened = (): string[] => (Array.isArray(window.history.state?.openNotes) ? window.history.state.openNotes : []);

/**
 * The notes about a team in one week, folded. While it's folded, the line says when something they typed isn't saved yet.
 * What they opened is open again when they come back with the browser, and never on a new visit: this page can be on a screen in class.
 */
export function NotesFold({ userId, team, week, text, open, children }: { userId: string; team: { id: string; name: string }; week: number; text: string; /** From the start. */ open: boolean; children: ReactNode }) {
  const key = draftKey(userId, team.id, week);
  const box = useRef<HTMLDetailsElement>(null);
  const first = useSyncExternalStore(never, () => kept(key), () => false);
  const [now, setNow] = useState<{ key: string; unsaved: boolean } | null>(null);
  const unsaved = now?.key === key ? now.unsaved : first;
  useEffect(() => onSignedOut(() => setNow({ key, unsaved: false })), [key]);
  useLayoutEffect(() => {
    if (opened().includes(team.id)) box.current!.open = true;
  }, [team.id]);
  function remember(isOpen: boolean) {
    setNow({ key, unsaved: kept(key) });
    const others = opened().filter((id) => id !== team.id);
    window.history.replaceState({ ...window.history.state, openNotes: isOpen ? [...others, team.id] : others }, "");
  }
  return (
    <details ref={box} data-notes="" className="group" open={open} onToggle={(event) => { if (event.target === event.currentTarget) remember(event.currentTarget.open); }}>
      <summary className="w-fit cursor-pointer font-medium text-link underline underline-offset-4">{text}{unsaved && <span className="group-open:hidden">, and yours isn&apos;t saved yet</span>}<span className="sr-only"> of {team.name}</span></summary>
      <div className="mt-4 grid gap-4">{children}</div>
    </details>
  );
}
