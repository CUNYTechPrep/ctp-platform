"use client";

import { useEffect, useRef } from "react";

import { agreedToLeave, askBeforeLeaving } from "@/lib/homework/ask-before-leaving";

/** Asks before they leave this page, for as long as `losing` says so. The question for closing the tab is the browser's own. */
export function useAskBeforeLeaving(losing: () => boolean, question?: string) {
  const now = useRef(losing);
  useEffect(() => {
    now.current = losing;
  });
  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!agreedToLeave() && now.current()) event.preventDefault();
    };
    const stopAsking = askBeforeLeaving(() => now.current(), undefined, question);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      stopAsking();
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [question]);
}
