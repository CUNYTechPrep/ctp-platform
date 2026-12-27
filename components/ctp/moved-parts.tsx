"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Sends an old link to a part of this page, like /me#badges, on to the page that has it now. The part after # never reaches the server. */
export function MovedParts({ parts }: { /** The new address of each part, by its old id. */ parts: Readonly<Record<string, string>> }) {
  const router = useRouter();
  useEffect(() => {
    const go = () => {
      const part = window.location.hash.slice(1);
      if (Object.hasOwn(parts, part)) router.replace(parts[part]!);
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, [parts, router]);
  return null;
}
