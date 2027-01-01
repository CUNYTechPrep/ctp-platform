"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "@/components/ui/sonner";

import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_NORTH_STAR } from "@/lib/team-plan/sprint";

import { sendSprint } from "./send";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "long", day: "numeric" });
type Star = { /** Empty without one. */ text: string; /** When it last changed. */ at: string | null };

function StarForm({ teamId, star, done }: { teamId: string; star: Star; done: () => void }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState(star.text);
  const [busy, setBusy] = useState(false);
  const typed = text.trim();
  const changed = typed !== star.text;
  /** Someone on the team changed it since this was opened. */
  const [opened] = useState(star.at);
  const newer = star.at !== opened;
  useAskBeforeLeaving(() => changed, "What you typed isn't saved yet, and leaving loses it. Leave anyway?");

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!changed || busy) return;
    setBusy(true);
    const problem = await sendSprint("PATCH", { teamId, text: typed, seen: star.at });
    setBusy(false);
    if (problem) toast.error(problem.title, { description: problem.description });
    else {
      toast.success(typed ? "Your North Star is saved" : "Your North Star is gone");
      done();
    }
    // Without an answer or signed out, a new page would take what's typed along.
    if (!problem || problem.stale) router.refresh();
  }

  return (
    <form aria-label="North Star" data-unsaved-sprint={changed ? "" : undefined} className="grid max-w-prose gap-2" onSubmit={(event) => void save(event)}>
      <Label htmlFor={id}>Your North Star</Label>
      <Input id={id} autoFocus aria-describedby={`${id}-hint`} maxLength={MAX_NORTH_STAR} readOnly={busy} value={text} onChange={(event) => setText(event.target.value)} />
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">One sentence: who does your project help, and what gets better for them? Up to {MAX_NORTH_STAR} characters.</p>
      {newer && <p role="alert" className="text-sm font-medium break-words">{star.text ? `Someone on your team changed it while you were typing. It says now: “${star.text}”` : "Someone on your team emptied it while you were typing."} Save to put yours in its place.</p>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="sm" disabled={!changed || busy}>Save the North Star</Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={done}>Cancel</Button>
      </div>
    </form>
  );
}

/** What the team builds, and under it the sentence they steer by. It's the same above every sprint, so the sprints stay in place. Without `writes` someone only reads it, and hears nothing when there's none. */
export function NorthStar({ teamId, title, star, writes = false, links }: { teamId: string; title: string; star: Star; writes?: boolean; /** Where the project is. */ links?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const none = star.text === "";
  const button = useRef<HTMLButtonElement>(null);
  /** The form is gone then, and it had the focus. */
  const closed = useRef(false);
  useEffect(() => {
    if (open || !closed.current) return;
    closed.current = false;
    button.current?.focus();
  }, [open]);
  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <h2 className="font-heading text-xl font-semibold break-words">{title}</h2>
        {!none && !open && <p className="max-w-prose text-lg break-words"><span className="sr-only">North Star: </span>{star.text}</p>}
        {!none && !open && star.at && (
          <p className="text-sm text-muted-foreground">
            {writes ? "Your North Star" : "The team's North Star"}, last changed on {DAY.format(new Date(star.at))}.
          </p>
        )}
      </div>
      {links}
      {writes && (open ? (
        <StarForm teamId={teamId} star={star} done={() => { closed.current = true; setOpen(false); }} />
      ) : (
        <Button ref={button} type="button" variant="outline" size="sm" className="w-fit" onClick={() => setOpen(true)}>{none ? "Write your North Star" : "Change the North Star"}</Button>
      ))}
    </div>
  );
}
