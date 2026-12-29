"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { formatClassTime } from "@/lib/homework/weeks";
import type { NextStandup } from "@/lib/standup/service";

/** A timer can't wait longer. The page is opened again long before that. */
const LONGEST = 2 ** 31 - 1;

/** When the next week opens, so nobody writes in the last one by mistake. It opens by itself then, unless there are words on the page that aren't saved. */
export function OpensNext({ opens: { week, at, wait }, shown, stay }: { opens: NextStandup; /** The week on the page. */ shown: number | null; /** The address that keeps this week open. Null when the page has more than one team, because their weeks can differ. */ stay: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    // A second later, so the server has it open too.
    if (wait + 1000 > LONGEST) return;
    const timer = setTimeout(() => {
      if (!document.querySelector("[data-unsaved]")) return router.refresh();
      setOpen(true);
      // Saving one note loads the page again. It stays on this week then, and the other boxes keep their words.
      if (stay) window.history.replaceState(window.history.state, "", stay);
    }, wait + 1000);
    return () => clearTimeout(timer);
  }, [router, stay, wait]);
  const from = shown === null ? "" : ` These are the notes from Week ${shown}.`;
  return (
    <p role="status">
      {open ? (
        <>
          Week {week} is open now.{from} Save them, then <Link href={`/me/team/standup?week=${week}`} className="text-link underline underline-offset-4">open Week {week}</Link>.
        </>
      ) : (
        <>
          Week {week} opens {formatClassTime(new Date(at))}.{from}
        </>
      )}
    </p>
  );
}
