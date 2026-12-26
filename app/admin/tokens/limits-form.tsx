"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dollars } from "@/lib/ai/code-use";
import { LIMIT_NAMES, type RouterLimit, type RouterLimits } from "@/lib/ai/limit-names";

const amount = ({ unit }: RouterLimit, value: number) => (unit === "usd" ? dollars(value) : `${value.toLocaleString("en-US")} credits`);
const standardOf = (limit: RouterLimit) => (limit.standard === null ? "no limit of its own" : amount(limit, limit.standard));
const startOf = ({ set, value }: RouterLimit) => (set && value !== null ? String(value) : "");

/** What's wrong with what they typed, or null. */
function problemWith({ max, unit }: RouterLimit, text: string): string | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value > max) return `Type a number from 0 to ${max.toLocaleString("en-US")}.`;
  return unit === "credits" && !Number.isInteger(value) ? "Type a whole number." : null;
}

/** The limits for every key of the router. An empty box is the default. */
export function LimitsView({ use }: { use: RouterLimits }) {
  return (
    <section aria-labelledby="key-limits" className="mt-12 grid min-w-0 gap-4">
      <div>
        <h2 id="key-limits" className="font-heading text-xl font-semibold">Limits for each key</h2>
        <p className="max-w-prose text-muted-foreground">
          {use.state === "off"
            ? "Setting limits isn't set up yet. It needs a token of the classroom router."
            : use.state === "unavailable"
              ? "The classroom router didn't answer, so the limits aren't available. The ones that were set still hold."
              : "Every key gets the same ones. At a limit, that part stops working for the key until the month or the hour is over. Months and hours are in UTC."}
        </p>
      </div>
      {use.state === "ok" && <LimitsForm key={JSON.stringify(use.limits)} limits={use.limits} />}
    </section>
  );
}

function LimitsForm({ limits }: { limits: RouterLimit[] }) {
  const router = useRouter();
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(limits.map((limit) => [limit.name, startOf(limit)])));
  const [busy, setBusy] = useState(false);
  const changed = limits.filter((limit) => typed[limit.name]!.trim() !== startOf(limit));
  const wrong = limits.some((limit) => problemWith(limit, typed[limit.name]!));

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || wrong || changed.length === 0) return;
    setBusy(true);
    try {
      const body = { limits: Object.fromEntries(changed.map(({ name }) => [name, typed[name]!.trim() === "" ? null : Number(typed[name])])) };
      const response = await fetch("/api/admin/router-limits", { method: "PUT", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
      if (response.ok) {
        toast.success("Limits saved", { description: "It can take a minute until every key follows." });
        router.refresh();
      } else {
        const answer = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error("Check the limits", { description: answer?.message ?? "Try again in a moment." });
      }
    } catch {
      toast.error("We couldn't tell if that worked", { description: "Check your connection, then reload the page." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void save(event)} noValidate className="grid gap-6 rounded-lg border border-border p-4">
      <p className="text-sm text-muted-foreground">Leave a box empty for the default. With 0, nobody can use that part.</p>
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {limits.map((limit) => {
          const id = `limit-${limit.name}`;
          const problem = problemWith(limit, typed[limit.name]!);
          return (
            <div key={limit.name} className="grid content-start gap-1.5">
              <Label htmlFor={id}>{LIMIT_NAMES[limit.name]}</Label>
              <div className="flex items-center gap-2">
                <Input
                  id={id}
                  inputMode="decimal"
                  autoComplete="off"
                  className="w-28"
                  value={typed[limit.name]}
                  onChange={(event) => setTyped((all) => ({ ...all, [limit.name]: event.target.value }))}
                  disabled={busy}
                  aria-invalid={problem ? true : undefined}
                  aria-describedby={`${id}-unit ${id}-about`}
                />
                <span id={`${id}-unit`} className="text-sm text-muted-foreground">
                  {limit.unit === "usd" ? "dollars" : "credits"} {limit.period === "hour" ? "an hour" : "a month"}
                </span>
              </div>
              <p id={`${id}-about`} className={problem ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
                {problem ?? `Default: ${standardOf(limit)}`}
              </p>
            </div>
          );
        })}
      </div>
      <div>
        <Button type="submit" disabled={busy || wrong || changed.length === 0}>
          {busy ? "Saving..." : "Save limits"}
        </Button>
      </div>
    </form>
  );
}
