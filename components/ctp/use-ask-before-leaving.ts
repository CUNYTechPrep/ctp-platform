"use client";

import { useEffect, useRef } from "react";

import { agreedToLeave, askBeforeLeaving } from "@/lib/homework/ask-before-leaving";

/** Asks before they leave this page, for as long as `losing` says so. The question for closing the tab is the browser's own. */
export function useAskBeforeLeaving(losing: () => boolean, question?: string, /** A page that has what they typed too, like the next step. */ keeps?: (to: URL) => boolean) {
  const now = useRef(losing);
  const next = useRef(keeps);
  useEffect(() => {
    now.current = losing;
    next.current = keeps;
  });
  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!agreedToLeave() && now.current()) event.preventDefault();
    };
    const stopAsking = askBeforeLeaving(() => now.current(), undefined, question, (to) => next.current?.(to) ?? false);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      stopAsking();
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [question]);
}
