"use client";

import { useEffect } from "react";

/**
 * Moves the end of a session that's a day old or more. Only an answer to a request of its own can set the cookie again,
 * and a page can't. It's asked for once, and when it fails the next page asks again.
 */
export function KeepSignedIn() {
  useEffect(() => {
    void fetch("/api/auth/get-session", { cache: "no-store" }).catch(() => null);
  }, []);
  return null;
}
