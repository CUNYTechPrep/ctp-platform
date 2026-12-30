"use client";

import { useEffect } from "react";

import { dropOldWork } from "@/lib/homework/kept-work";
import { dropOldForms } from "@/lib/pitches/kept-form";

/** Deletes what this browser kept for too long and nobody saved, of every account. It shows nothing. A page for pitches does it itself, because it knows until when votes are open now. */
export function DropOldDrafts() {
  useEffect(() => {
    try {
      dropOldWork(localStorage, new Date());
      dropOldForms(localStorage, new Date());
    } catch {
      // The browser doesn't let us look.
    }
  }, []);
  return null;
}
