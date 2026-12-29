"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Moves the end of a session that's a day old or more. Only an answer to a request of its own can set the cookie again,
 * and a page can't. It's asked for when the page loads if the end can move then (`renews`), and in a tab that stays open when
 * they open another page or come back to it. That's once a day at most, and the server decides how far the end moves.
 */
export function KeepSignedIn({ renews }: { renews: boolean }) {
  const pathname = usePathname();
  const nextAt = useRef<number | null>(null);
  useEffect(() => {
    nextAt.current ??= renews ? 0 : Date.now() + DAY_MS;
    const ask = () => {
      if (document.visibilityState !== "visible" || Date.now() < nextAt.current!) return;
      nextAt.current = Date.now() + DAY_MS;
      void fetch("/api/auth/get-session", { cache: "no-store" }).catch(() => null);
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => document.removeEventListener("visibilitychange", ask);
  }, [pathname, renews]);
  return null;
}
