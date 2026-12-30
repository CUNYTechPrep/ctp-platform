"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { LiveSource } from "@/lib/attendance/live";
import { answered, madeUpMeeting, madeUpSheet } from "@/lib/attendance/made-up-meeting";
import type { ClassChange } from "@/lib/attendance/marks";

import { ClassView } from "../[id]/class-view";
import type { Sent } from "../send-change";

/** Before the start: a meeting that nothing comes from. */
const QUIET: LiveSource = () => () => {};

function Class({ startsAt, meeting }: { startsAt: string; meeting: LiveSource }) {
  const [first] = useState(() => madeUpSheet(startsAt));
  const sheet = useRef(first);
  const save = async (change: ClassChange): Promise<Sent> => ({ ok: true, sheet: (sheet.current = answered(sheet.current, change)) });
  return <ClassView sheet={first} meeting={meeting} save={save} madeUp />;
}

/** The page of a class, with made-up people and a meeting that plays when someone starts it. */
export function MadeUpClassView({ startsAt, meeting }: { startsAt: string; /** Another one for the stories. */ meeting?: LiveSource }) {
  const [run, setRun] = useState(0);
  const [plays] = useState(() => meeting ?? madeUpMeeting(startsAt));
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
        <p className="max-w-prose">
          <strong className="font-semibold">This class is made up.</strong> Its meeting plays for a minute and a half, and each second is a minute of class. The marks come by themselves. Change what you want, and confirm it at the end. Nothing is saved, and it&apos;s gone when you reload.
        </p>
        <Button type="button" onClick={() => setRun(run + 1)}>
          {run === 0 ? "Start the meeting" : "Start over"}
        </Button>
      </div>
      <Class key={Math.max(run, 1)} startsAt={startsAt} meeting={run === 0 ? QUIET : plays} />
    </>
  );
}
