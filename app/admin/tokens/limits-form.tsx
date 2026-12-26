"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LIMIT_NAMES, limitAmount, PERIODS, type RouterLimit, type RouterLimits } from "@/lib/ai/limit-names";

const standardOf = ({ standard, unit }: RouterLimit) => (standard === null ? "no limit of its own" : limitAmount(standard, unit));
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
      {use.state === "ok" && <LimitsNow limits={use.limits} />}
      {use.state === "ok" && <LimitsForm key={JSON.stringify(use.limits)} limits={use.limits} />}
    </section>
  );
}

/** What holds at the moment, and whether staff chose it. */
function LimitsNow({ limits }: { limits: RouterLimit[] }) {
  return (
    <div className="grid gap-3">
      <h3 className="font-heading text-base font-semibold">Now</h3>
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        {limits.map((limit) => (
          <div key={limit.name} className="min-w-0 border-l-2 border-border pl-3">
            <dt className="text-sm text-muted-foreground">{LIMIT_NAMES[limit.name]}</dt>
            <dd className="font-medium tabular-nums">{limit.value === null ? "No limit of its own" : limit.value === 0 ? "Turned off" : `${limitAmount(limit.value, limit.unit)} ${PERIODS[limit.period]}`}</dd>
            <dd className="text-sm text-muted-foreground">{limit.set ? `Set by staff. Default: ${standardOf(limit)}` : "Default"}</dd>
          </div>
        ))}
      </dl>
      {limits.some(({ name, value }) => value === null && (name === "generate" || name === "vision")) && <p className="text-sm text-muted-foreground">Without a limit of their own, text and images still stop at the hourly limit for all the Claude models together.</p>}
    </div>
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
    <form onSubmit={(event) => void save(event)} noValidate aria-labelledby="change-limits" className="grid gap-6 rounded-lg border border-border p-4">
      <h3 id="change-limits" className="font-heading text-base font-semibold">Change the limits</h3>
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
