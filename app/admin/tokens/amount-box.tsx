import type { ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Rules = { min?: number; max: number; whole?: boolean };
/** What's wrong with a typed number, or null. An empty box is never wrong. */
export function amountProblem(text: string, { min = 0, max, whole = false }: Rules): string | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < min || value > max) return `Type a number from ${min.toLocaleString("en-US")} to ${max.toLocaleString("en-US")}.`;
  return whole && !Number.isInteger(value) ? "Type a whole number." : null;
}
export const toAmount = (text: string) => (text.trim() === "" ? null : Number(text));
export const fromAmount = (value: number | null) => (value === null ? "" : String(value));

/** A box for a number, with its unit beside it and what an empty one means under it. */
export function AmountBox({ id, label, unit, about, value, onChange, rules, placeholder, busy }: { id: string; label: string; unit: string; about: ReactNode; value: string; onChange: (text: string) => void; rules: Rules; placeholder?: string; busy: boolean }) {
  const problem = amountProblem(value, rules);
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input id={id} inputMode="decimal" autoComplete="off" className="w-32 shrink-0" placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} disabled={busy} aria-invalid={problem ? true : undefined} aria-describedby={`${id}-unit ${id}-about`} />
        <span id={`${id}-unit`} className="text-sm text-muted-foreground">{unit}</span>
      </div>
      <p id={`${id}-about`} className={problem ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{problem ?? about}</p>
    </div>
  );
}
