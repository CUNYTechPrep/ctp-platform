"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { Choice, StepId, TourPage } from "@/lib/tours/steps";

/** What the stops of a tour get. `did` checks and saves a step. */
export type StopsProps<Page extends TourPage> = { page: Page; looking: boolean; busy: boolean; /** Every one of these is done. */ over: (...steps: StepId[]) => boolean; wrongAt: (...steps: StepId[]) => string | null; did: (step: StepId, answer?: string) => void };

export const PlainLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="w-fit font-medium text-link underline underline-offset-4">
    {children}
  </Link>
);
export const Done = ({ children }: { children: ReactNode }) => (
  <p className="flex items-start gap-2">
    <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

export const Wrong = ({ children }: { children: string | null }) =>
  children && (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  );

/** One stop. Its check is there once everything in it is done. */
export function Stop({ title, done, children }: { title: string; done: boolean; children: ReactNode }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const before = useRef(done);
  // The button that finished it is gone, so the keyboard goes to the title, which says that it's done.
  useEffect(() => {
    if (done && !before.current && document.activeElement === document.body) heading.current?.focus();
    before.current = done;
  }, [done]);
  return (
    <li>
      <section aria-labelledby={id} className="grid gap-4 border-t border-border pt-6">
        <h2 ref={heading} id={id} tabIndex={-1} className="flex scroll-mt-20 items-center gap-2 font-heading text-xl font-semibold">
          {title}
          {done && (
            <>
              <CircleCheck className="size-5 shrink-0 text-success" aria-hidden="true" />
              <span className="sr-only">, done</span>
            </>
          )}
        </h2>
        {children}
      </section>
    </li>
  );
}

/** A question with one right answer. */
export function Pick({ asks, choices, busy, wrong, onPick }: { asks: string; choices: Choice[]; busy: boolean; wrong: string | null; onPick: (id: string) => void }) {
  const name = useId();
  const [picked, setPicked] = useState("");
  return (
    <form
      className="grid gap-3"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (!busy && picked) onPick(picked);
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-medium">{asks}</legend>
        {choices.map(({ id, text }) => (
          <label key={id} className="flex w-fit items-start gap-2">
            <input type="radio" name={name} value={id} checked={picked === id} onChange={() => setPicked(id)} className="mt-1 size-4 shrink-0 accent-primary" />
            <span>{text}</span>
          </label>
        ))}
      </fieldset>
      <Button type="submit" variant="outline" className="w-fit" aria-disabled={busy || !picked}>
        Check
      </Button>
      <Wrong>{wrong}</Wrong>
    </form>
  );
}
