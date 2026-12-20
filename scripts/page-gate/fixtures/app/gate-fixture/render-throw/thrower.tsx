"use client";

import { useEffect, useState } from "react";

// Throws during a client render, after the page has hydrated.
export function Thrower() {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(true), []);
  if (broken) throw new Error("gate fixture: render-time throw");
  return <p>Rendering</p>;
}
