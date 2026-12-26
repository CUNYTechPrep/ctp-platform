"use client";

import { useEffect, useRef, useState } from "react";

import { askBeforeLeaving } from "@/lib/homework/ask-before-leaving";
import { createDraftSaver, type DraftSaver, type SaveState, type Send } from "@/lib/homework/draft-saver";
import { leftWork } from "@/lib/homework/last-saved";

/** Whose page this is, and the version it shows. Both go with every save. */
export type DraftOwner = { itemId: string; versionId: string; userId: string };

/** Browsers refuse bigger bodies than 64 KiB when a request has to outlive the page. */
const KEEPALIVE_MAX_BYTES = 60_000;

/** Exported for its test. */
export function sendTo({ itemId, versionId, userId }: DraftOwner, leaving: () => boolean): Send {
  return async (patch) => {
    const body = JSON.stringify({ ...patch, versionId, openedBy: userId });
    try {
      const response = await fetch(`/api/homework/items/${encodeURIComponent(itemId)}/draft`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body,
        // Lets the last save finish while the page closes. A bigger one is sent the usual way, which works as long as the tab stays open.
        keepalive: leaving() && new TextEncoder().encode(body).length <= KEEPALIVE_MAX_BYTES,
      });
      if (!response.ok) {
        const said = (await response.json().catch(() => null)) as { message?: string } | null;
        return { status: response.status, message: said?.message };
      }
      return (await response.json()) as { updatedAt: string };
    } catch {
      return null;
    }
  };
}

/** Saves work as it's typed, and once more when the page is hidden. Null when nothing here is to be saved. */
export function useDraft({ itemId, versionId, userId, updatedAt, enabled, send }: DraftOwner & { updatedAt: string | null; enabled: boolean; send?: Send }): { saver: DraftSaver | null; state: SaveState; why: string | undefined } {
  const [{ state, why }, setState] = useState<{ state: SaveState; why?: string }>({ state: "idle" });
  const saver = useRef<DraftSaver | null>(null);
  const first = useRef({ updatedAt, send });

  useEffect(() => {
    if (!enabled) return;
    let leaving = false;
    const made = createDraftSaver({ updatedAt: first.current.updatedAt, send: first.current.send ?? sendTo({ itemId, versionId, userId }, () => leaving), onState: (next) => setState({ state: next, why: made.why }) });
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
    const stopAsking = askBeforeLeaving(() => made.stuck);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      stopAsking();
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onLeave);
      leftWork(userId, itemId, () => made.updatedAt, made.flush());
      made.dispose();
      first.current.updatedAt = made.updatedAt;
      saver.current = null;
    };
  }, [enabled, itemId, versionId, userId]);

  return {
    get saver() {
      return saver.current;
    },
    state,
    /** The server's reason, when it refused what they wrote. */
    why,
  };
}
