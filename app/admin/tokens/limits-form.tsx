"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { saysWhy } from "@/lib/admin/audit-note";
import { LIMIT_NAMES, LIMIT_ORDER, limitAmount, PERIODS, TOKEN_NAMES, tokenAmount, type KeyPart, type RouterLimit, type RouterLimits, type TokenLimit } from "@/lib/ai/limit-names";

import { AnswerNote } from "./answer-note";
import { sendChange, type Answer } from "./send-change";

const URL = "/api/admin/router-limits";

/** One limit: its row in the list, and its box. `part` is where it goes in the request. */
type Row = {
  part: "limits" | "tokens";
  name: string;
  label: string;
  value: number | null;
  /** A value in words. */
  words: (value: number | null) => string;
  /** Missing when only the amount is known. Then it can't be changed either. */
  change?: { standard: number | null; set: boolean; unit: string; min: number; max: number; whole: boolean };
};

const moneyWords = ({ unit, period }: Pick<RouterLimit, "unit" | "period">) => (value: number | null) => (value === null ? "No limit of its own" : value === 0 ? "Turned off" : `${limitAmount(value, unit)} ${PERIODS[period]}`);
const moneyRow = ({ name, value, standard, set, max, unit, period }: RouterLimit): Row => ({
  part: "limits",
  name,
  label: LIMIT_NAMES[name],
  value,
  words: moneyWords({ unit, period }),
  change: { standard, set, unit: `${unit === "usd" ? "dollars" : "credits"} ${PERIODS[period]}`, min: 0, max, whole: unit === "credits" },
});
const tokenWords = (value: number | null) => tokenAmount(value ?? 0);
const tokenRow = ({ name, value, standard, set, min, max }: TokenLimit): Row => ({ part: "tokens", name, label: TOKEN_NAMES[name], value, words: tokenWords, change: { standard, set, unit: "tokens", min, max, whole: true } });

/** The keys show the limits for every key too, without the defaults. */
function rowsOfKeys(parts: KeyPart[]): Row[] {
  return LIMIT_ORDER.flatMap((name) => {
    // One with a limit of its own doesn't say what the others have.
    const part = parts.find((one) => one.name === name && !one.own);
    return part ? [{ part: "limits" as const, name, label: LIMIT_NAMES[name], value: part.limit, words: moneyWords(part) }] : [];
  });
}

const idOf = ({ part, name }: Row) => `${part}-${name}`;
const startOf = ({ value, change }: Row) => (change?.set && value !== null ? String(value) : "");
const startOfAll = (rows: Row[]) => Object.fromEntries(rows.map((row) => [idOf(row), startOf(row)]));
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** What's wrong with what they typed, or null. */
function problemWith({ change }: Row, text: string): string | null {
  if (!change || text === "") return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < change.min || value > change.max) return `Type a number from ${change.min.toLocaleString("en-US")} to ${change.max.toLocaleString("en-US")}.`;
  return change.whole && !Number.isInteger(value) ? "Type a whole number." : null;
}

const WHY = {
  ok: "Every key gets the same ones. Months and hours are in UTC. Leave a box empty for the default.",
  off: "Changing limits isn't set up yet. It needs a token of the classroom router.",
  unavailable: "The classroom router didn't answer, so the limits can't be changed right now. The ones that were set still hold.",
};

/** The limits of every key of the router: what holds now, and the box to change it, in one list. */
export function LimitsView({ use, keyParts = [], checks = false }: { use: RouterLimits; /** The router can say what a change would do, and give a key its own limits. */ checks?: boolean; /** What the keys say about their limits, for when the router's own list isn't there. */ keyParts?: KeyPart[] }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = use.state === "ok" ? [...use.limits.map(moneyRow), ...(use.tokens ?? []).map(tokenRow)] : rowsOfKeys(keyParts);
  return (
    <section aria-labelledby="key-limits" className="grid min-w-0 gap-6">
      <div>
        <h2 id="key-limits" ref={heading} tabIndex={-1} className="scroll-mt-20 font-heading text-xl font-semibold">Limits for each key</h2>
        <p className="max-w-prose text-muted-foreground">{WHY[use.state]}{use.state === "ok" && checks && " A key can have its own with Limits next to it."}</p>
      </div>
      {use.state === "ok" ? <LimitsForm rows={rows} checks={checks} onSaved={() => heading.current?.focus()} /> : <Groups rows={rows} />}
    </section>
  );
}

type Boxes = { typed: Record<string, string>; busy: boolean; onType: (id: string, text: string) => void };

/** The rows under their headings. A new kind of limit is one more row or group here. */
function Groups({ rows, boxes }: { rows: Row[]; boxes?: Boxes }) {
  const money = rows.filter(({ part }) => part === "limits");
  const tokens = rows.filter(({ part }) => part === "tokens");
  const shared = money.some(({ name, value }) => value === null && (name === "generate" || name === "vision"));
  return (
    <>
      {money.length > 0 && (
        <Group id="limits-money" title="What a key can spend" about={`At a limit, that part stops working for the key until the month or the hour is over.${boxes ? " With 0, nobody can use it." : ""}`} rows={money} boxes={boxes}>
          {shared && "Without a limit of their own, text and images still stop at the hourly limit for all the Claude models together."}
        </Group>
      )}
      {tokens.length > 0 && (
        <Group id="limits-tokens" title="Tokens in one request" about="Long prompts cost the most. The router refuses a prompt over its limit, and says why. A reply over its limit stops there." rows={tokens} boxes={boxes}>
          Prompt limit next to a key, on the Keys page, can give that one longer prompts.
        </Group>
      )}
    </>
  );
}

function Group({ id, title, about, rows, boxes, children }: { id: string; title: string; about: string; rows: Row[]; boxes?: Boxes; /** A note under the list. */ children?: string | false }) {
  return (
    <div className="grid min-w-0 gap-3">
      <div>
        <h3 id={id} className="font-heading text-base font-semibold">{title}</h3>
        <p className="max-w-prose text-sm text-muted-foreground">{about}</p>
      </div>
      <ul aria-labelledby={id} className="divide-y divide-border rounded-lg border border-border">
        {rows.map((row) => (
          <LimitRow key={row.name} row={row} boxes={boxes} />
        ))}
      </ul>
      {children && <p className="max-w-prose text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}

function LimitRow({ row, boxes }: { row: Row; boxes?: Boxes }) {
  const { label, value, words, change } = row;
  const id = idOf(row);
  const text = boxes?.typed[id] ?? "";
  const problem = problemWith(row, text.trim());
  const standard = change && lower(words(change.standard));
  return (
    <li className="grid gap-x-6 gap-y-2 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_17rem] sm:items-start">
      {boxes && change ? <Label htmlFor={id} className="leading-6">{label}</Label> : <span className="text-sm leading-6 font-medium">{label}</span>}
      <div id={`${id}-now`} className="min-w-0">
        <span className="block font-medium tabular-nums">{words(value)}</span>
        {change && <span className="block text-sm text-muted-foreground">{change.set ? `Set by staff. The default is ${standard}.` : "The default"}</span>}
      </div>
      {boxes && change && (
        <div className="grid gap-1.5">
          <div className="flex items-center gap-2">
            <Input
              id={id}
              inputMode="decimal"
              autoComplete="off"
              className="w-28 shrink-0"
              placeholder="Default"
              value={text}
              onChange={(event) => boxes.onType(id, event.target.value)}
              disabled={boxes.busy}
              aria-invalid={problem ? true : undefined}
              aria-describedby={`${id}-unit ${id}-now${problem ? ` ${id}-problem` : ""}`}
            />
            <span id={`${id}-unit`} className="text-sm text-muted-foreground">{change.unit}</span>
          </div>
          {problem && <p id={`${id}-problem`} className="text-sm text-destructive">{problem}</p>}
        </div>
      )}
    </li>
  );
}

function LimitsForm({ rows, checks, onSaved }: { rows: Row[]; checks: boolean; onSaved: () => void }) {
  const router = useRouter();
  const start = JSON.stringify(startOfAll(rows));
  const [from, setFrom] = useState(start);
  const [typed, setTyped] = useState<Record<string, string>>(() => startOfAll(rows));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  /** What the router said about it before it's saved, or why saving didn't work. */
  const [answer, setAnswer] = useState<Answer | null>(null);
  /** The check was fine, so a problem after that came from saving. */
  const [looked, setLooked] = useState(true);
  const saved = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  // The router has other limits now, so the boxes start from those.
  if (from !== start) {
    setFrom(start);
    setTyped(startOfAll(rows));
  }
  const textOf = (row: Row) => (typed[idOf(row)] ?? "").trim();
  const next = (row: Row) => (textOf(row) === "" ? null : Number(textOf(row)));
  const changed = rows.filter((row) => textOf(row) !== startOf(row));
  const wrong = rows.some((row) => problemWith(row, textOf(row)));

  /** One request with both parts: the router takes all of it or nothing. */
  const body = () => {
    const part = (name: Row["part"]) => {
      const some = changed.filter((row) => row.part === name);
      return some.length > 0 ? { [name]: Object.fromEntries(some.map((row) => [row.name, next(row)])) } : {};
    };
    return { ...part("limits"), ...part("tokens") };
  };

  async function review(event: FormEvent) {
    event.preventDefault();
    if (busy || wrong || changed.length === 0) return;
    saved.current = false;
    setAnswer(null);
    setWhy("");
    if (checks) {
      setBusy(true);
      const result = await sendChange(URL, body(), { check: true });
      setAnswer(result);
      setLooked(result.ok);
      setBusy(false);
    }
    setOpen(true);
  }

  async function save() {
    setBusy(true);
    const result = await sendChange(URL, { ...body(), note: why });
    setBusy(false);
    if (result.ok) {
      saved.current = true;
      setOpen(false);
      toast.success("Limits saved", { description: "It can take a minute until every key follows." });
      router.refresh();
    } else setAnswer(result);
  }

  // Without a check that went well, or with too much money, pressing Change can't help.
  const stopped = answer !== null && !answer.ok && (answer.over.length > 0 || !looked);

  return (
    <form onSubmit={(event) => void review(event)} noValidate aria-labelledby="key-limits" className="grid min-w-0 gap-8">
      <Groups rows={rows} boxes={{ typed, busy, onType: (id, text) => setTyped((all) => ({ ...all, [id]: text })) }} />
      <div>
        <Button ref={button} type="submit" disabled={busy || wrong || changed.length === 0}>{busy && !open ? "Checking..." : "Save limits"}</Button>
      </div>
      <Dialog open={open} onOpenChange={(to) => !busy && setOpen(to)}>
        <DialogContent
          className="grid-cols-1"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // After a save, the button they came from can't be pressed anymore.
            if (saved.current) onSaved();
            else button.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>{changed.length === 1 ? "Change this limit?" : `Change these ${changed.length} limits?`}</DialogTitle>
            <DialogDescription>It holds for every key{checks && " without a limit of its own"}, also the ones that apps use.</DialogDescription>
          </DialogHeader>
          <ul aria-label="What changes" tabIndex={0} className="grid max-h-72 gap-3 overflow-y-auto">
            {changed.map((row) => (
              <li key={idOf(row)} className="grid gap-0.5">
                <span className="text-sm text-muted-foreground">{row.label}</span>
                <span className="flex flex-wrap items-center gap-x-2 tabular-nums">
                  {row.words(row.value)}
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <span className="sr-only">changes to</span>
                  <strong className="font-medium">{next(row) === null ? `${row.words(row.change?.standard ?? null)}, the default` : row.words(next(row))}</strong>
                </span>
              </li>
            ))}
          </ul>
          <AnswerNote answer={answer} />
          {!stopped && <WhyBox value={why} onChange={setWhy} needed disabled={busy} />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>Back</Button>
            {!stopped && <Button type="button" onClick={() => void save()} disabled={busy || !saysWhy(why)}>{busy ? "Saving..." : "Change"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
