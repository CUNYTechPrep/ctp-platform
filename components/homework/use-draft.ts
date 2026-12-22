"use client";

import { useEffect, useRef, useState } from "react";

import { createDraftSaver, type DraftSaver, type SaveState, type Send } from "@/lib/homework/draft-saver";

function sendTo(itemId: string, leaving: () => boolean): Send {
  return async (body) => {
    try {
      const response = await fetch(`/api/homework/items/${encodeURIComponent(itemId)}/draft`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        // Lets the last save finish while the page closes. Browsers only allow it for small ones.
        keepalive: leaving(),
      });
      if (!response.ok) return { status: response.status };
      return (await response.json()) as { updatedAt: string };
    } catch {
      return null;
    }
  };
}

/** Saves work as it's typed, and once more when the page is hidden. Null when nothing here is to be saved. */
export function useDraft({ itemId, updatedAt, enabled, send }: { itemId: string; updatedAt: string | null; enabled: boolean; send?: Send }): { saver: DraftSaver | null; state: SaveState } {
  const [state, setState] = useState<SaveState>("idle");
  const saver = useRef<DraftSaver | null>(null);
  const first = useRef({ updatedAt, send });

  useEffect(() => {
    if (!enabled) return;
    let leaving = false;
    const made = createDraftSaver({ updatedAt: first.current.updatedAt, send: first.current.send ?? sendTo(itemId, () => leaving), onState: setState });
    saver.current = made;
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      leaving = true;
      void made.flush().finally(() => (leaving = false));
    };
    // The browser's own "leave this page?" question, only while something isn't saved.
    const onLeave = (event: BeforeUnloadEvent) => {
      if (made.unsaved) event.preventDefault();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onLeave);
      void made.flush();
      made.dispose();
      first.current.updatedAt = made.updatedAt;
      saver.current = null;
    };
  }, [enabled, itemId]);

  return {
    get saver() {
      return saver.current;
    },
    state,
  };
}
