"use client";

import { useId } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isWholeMillions, readTokens } from "@/lib/ai/brought";

export type TypedLimits = { all: string; each: string };
export const typedLimits = (all: number | null, each: number | null): TypedLimits => ({ all: all?.toLocaleString("en-US") ?? "", each: each?.toLocaleString("en-US") ?? "" });
/** What's typed for everyone together. A partner's own limit is in whole millions. */
const readAll = (typed: string, own: boolean) => { const value = readTokens(typed); return value !== undefined && own && !isWholeMillions(value) ? undefined : value; };
/** Null when one of them isn't a whole number that fits. */
export function limitsFrom({ all, each }: TypedLimits, own = false): { all: number | null; key: number | null } | null {
  const [one, two] = [readAll(all, own), readTokens(each)];
  return one === undefined || two === undefined ? null : { all: one, key: two };
}

/** The two boxes for the limits of a partner's backend, for the partner and for CTP. */
export function TokenLimits({ typed, onType, busy, own = false }: { typed: TypedLimits; onType: (typed: TypedLimits) => void; busy: boolean; /** The partner's own. */ own?: boolean }) {
  const id = useId();
  const box = (part: keyof TypedLimits, label: string, about: string, millions = false) => {
    const wrong = readAll(typed[part], millions) === undefined;
    return (
      <div className="grid content-start gap-1.5">
        <Label htmlFor={`${id}-${part}`}>{label}</Label>
        <Input id={`${id}-${part}`} inputMode="numeric" autoComplete="off" placeholder="No limit" value={typed[part]} onChange={(event) => onType({ ...typed, [part]: event.target.value })} disabled={busy} aria-invalid={wrong ? true : undefined} aria-describedby={`${id}-${part}-about`} />
        <p id={`${id}-${part}-about`} className={wrong ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{!wrong ? about : millions ? "Type whole millions of tokens, like 5,000,000." : "Type a whole number of tokens."}</p>
      </div>
    );
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {own ? box("all", "Everyone together", "In whole millions. When it's reached, models stop until next month.", true) : box("all", "Everyone together", "Everything stops when it's reached, until the 1st at midnight UTC.")}
      {box("each", "Each key, on each model", "So one person can't use it all up.")}
    </div>
  );
}
