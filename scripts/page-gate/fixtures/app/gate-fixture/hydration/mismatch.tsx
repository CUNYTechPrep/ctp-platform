"use client";

// The server renders "server"; the browser's first render says "browser". React reports a hydration mismatch.
export function Mismatch() {
  return <p>{typeof window === "undefined" ? "server" : "browser"}</p>;
}
