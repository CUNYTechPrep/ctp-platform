"use client";

import { useEffect } from "react";

// Logs a console error after mount.
export function Logger() {
  useEffect(() => {
    console.error("gate fixture: console.error after mount");
  }, []);
  return <p>Logging</p>;
}
