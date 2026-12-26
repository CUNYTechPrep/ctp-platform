"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LIMIT_NAMES, limitAmount, PERIODS, TOKEN_NAMES, tokenAmount, type RouterLimit, type RouterLimits, type TokenLimit } from "@/lib/ai/limit-names";

/** One limit, in the words and the numbers that the list and the form need. */
type Field = { name: string; label: string; now: string; standard: string; set: boolean; value: number | null; unit: string; min: number; max: number; whole: boolean };

const moneyField = ({ name, value, standard, set, max, unit, period }: RouterLimit): Field => ({
  name,
  label: LIMIT_NAMES[name],
  now: value === null ? "No limit of its own" : value === 0 ? "Turned off" : `${limitAmount(value, unit)} ${PERIODS[period]}`,
  standard: standard === null ? "no limit of its own" : limitAmount(standard, unit),
  set,
  value,
  unit: `${unit === "usd" ? "dollars" : "credits"} ${PERIODS[period]}`,
  min: 0,
  max,
  whole: unit === "credits",
});
const tokenField = ({ name, value, standard, set, min, max }: TokenLimit): Field => ({ name, label: TOKEN_NAMES[name], now: tokenAmount(value), standard: tokenAmount(standard), set, value, unit: "tokens", min, max, whole: true });

const startOf = ({ set, value }: Field) => (set && value !== null ? String(value) : "");

/** What's wrong with what they typed, or null. */
function problemWith({ min, max, whole }: Pick<Field, "min" | "max" | "whole">, text: string): string | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < min || value > max) return `Type a number from ${min.toLocaleString("en-US")} to ${max.toLocaleString("en-US")}.`;
  return whole && !Number.isInteger(value) ? "Type a whole number." : null;
}

/** The limits for every key of the router. An empty box is the default. */
export function LimitsView({ use }: { use: RouterLimits }) {
  const money = use.state === "ok" ? use.limits.map(moneyField) : [];
  const tokens = use.state === "ok" ? (use.tokens?.map(tokenField) ?? []) : [];
  return (
    <>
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
        {use.state === "ok" && (
          <>
            <LimitsNow fields={money}>
              {use.limits.some(({ name, value }) => value === null && (name === "generate" || name === "vision")) && <p className="text-sm text-muted-foreground">Without a limit of their own, text and images still stop at the hourly limit for all the Claude models together.</p>}
            </LimitsNow>
            <LimitsForm key={JSON.stringify(money)} part="limits" title="Change the limits" about="Leave a box empty for the default. With 0, nobody can use that part." button="Save limits" fields={money} />
          </>
        )}
      </section>
      {tokens.length > 0 && (
        <section aria-labelledby="token-limits" className="mt-12 grid min-w-0 gap-4">
          <div>
            <h2 id="token-limits" className="font-heading text-xl font-semibold">Tokens in one request</h2>
            <p className="max-w-prose text-muted-foreground">
              Long prompts cost the most. The router refuses a prompt over its limit, and says why. A reply over its limit stops there. These hold for every key, and <strong className="font-medium">Prompt limit</strong> next to a key can give that one more.
            </p>
          </div>
          <LimitsNow fields={tokens} />
          <LimitsForm key={JSON.stringify(tokens)} part="tokens" title="Change the token limits" about="Leave a box empty for the default." button="Save token limits" fields={tokens} />
        </section>
      )}
    </>
  );
}

/** What holds at the moment, and whether staff chose it. */
function LimitsNow({ fields, children }: { fields: Field[]; children?: ReactNode }) {
  return (
    <div className="grid gap-3">
      <h3 className="font-heading text-base font-semibold">Now</h3>
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        {fields.map(({ name, label, now, set, standard }) => (
          <div key={name} className="min-w-0 border-l-2 border-border pl-3">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{now}</dd>
            <dd className="text-sm text-muted-foreground">{set ? `Set by staff. Default: ${standard}` : "Default"}</dd>
          </div>
        ))}
      </dl>
      {children}
    </div>
  );
}

function LimitsForm({ part, title, about, button, fields }: { /** Its name in the request. */ part: "limits" | "tokens"; title: string; about: string; button: string; fields: Field[] }) {
  const router = useRouter();
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((limit) => [limit.name, startOf(limit)])));
  const [busy, setBusy] = useState(false);
  const changed = fields.filter((limit) => typed[limit.name]!.trim() !== startOf(limit));
  const wrong = fields.some((limit) => problemWith(limit, typed[limit.name]!));

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || wrong || changed.length === 0) return;
    setBusy(true);
    try {
      const body = { [part]: Object.fromEntries(changed.map(({ name }) => [name, typed[name]!.trim() === "" ? null : Number(typed[name])])) };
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
    <form onSubmit={(event) => void save(event)} noValidate aria-labelledby={`change-${part}`} className="grid gap-6 rounded-lg border border-border p-4">
      <h3 id={`change-${part}`} className="font-heading text-base font-semibold">{title}</h3>
      <p className="text-sm text-muted-foreground">{about}</p>
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map((limit) => {
          const id = `${part}-${limit.name}`;
          const problem = problemWith(limit, typed[limit.name]!);
          return (
            <div key={limit.name} className="grid content-start gap-1.5">
              <Label htmlFor={id}>{limit.label}</Label>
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
                  {limit.unit}
                </span>
              </div>
              <p id={`${id}-about`} className={problem ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
                {problem ?? `Default: ${limit.standard}`}
              </p>
            </div>
          );
        })}
      </div>
      <div>
        <Button type="submit" disabled={busy || wrong || changed.length === 0}>
          {busy ? "Saving..." : button}
        </Button>
      </div>
    </form>
  );
}
