"use client";

import { useId } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { readTokens } from "@/lib/ai/brought";

export type TypedLimits = { all: string; each: string };
export const typedLimits = (all: number | null, each: number | null): TypedLimits => ({ all: all?.toLocaleString("en-US") ?? "", each: each?.toLocaleString("en-US") ?? "" });
/** Null when one of them isn't a whole number that fits. */
export function limitsFrom({ all, each }: TypedLimits): { all: number | null; key: number | null } | null {
  const [one, two] = [readTokens(all), readTokens(each)];
  return one === undefined || two === undefined ? null : { all: one, key: two };
}

/** The two boxes for the limits of a partner's backend, for the partner and for CTP. */
export function TokenLimits({ typed, onType, busy }: { typed: TypedLimits; onType: (typed: TypedLimits) => void; busy: boolean }) {
  const id = useId();
  const box = (part: keyof TypedLimits, label: string, about: string) => {
    const wrong = readTokens(typed[part]) === undefined;
    return (
      <div className="grid content-start gap-1.5">
        <Label htmlFor={`${id}-${part}`}>{label}</Label>
        <Input id={`${id}-${part}`} inputMode="numeric" autoComplete="off" placeholder="No limit" value={typed[part]} onChange={(event) => onType({ ...typed, [part]: event.target.value })} disabled={busy} aria-invalid={wrong ? true : undefined} aria-describedby={`${id}-${part}-about`} />
        <p id={`${id}-${part}-about`} className={wrong ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{wrong ? "Type a whole number of tokens." : about}</p>
      </div>
    );
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {box("all", "Everyone together", "Everything stops when it's reached, until the 1st at midnight UTC.")}
      {box("each", "Each key, on each model", "So one person can't use it all up.")}
    </div>
  );
}
