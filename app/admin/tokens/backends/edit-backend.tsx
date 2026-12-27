"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { backendName, type Backend } from "@/lib/ai/backends";
import { limitAmount } from "@/lib/ai/limit-names";

import { AmountBox, amountProblem, fromAmount, toAmount } from "../amount-box";
import { ChangeDialog } from "../change-dialog";
import { PickBox } from "../pick-box";

const USUAL_WARN = 80;
const startOf = ({ name, limit, warn, account }: Backend) => ({ name: name ?? "", limit: fromAmount(limit), warn: String(warn), failover: account?.failover ?? null, failoverMax: fromAmount(account?.failoverMax ?? null) });

/** The name, the limits and the failover of one account. */
export function EditBackend({ backend, partner, others }: { backend: Backend; /** An EPL partner owns it, and has a limit of their own. */ partner: boolean; /** The backends it can go on with. */ others: Backend[] }) {
  const { id, unit, account } = backend;
  // Only one of CTP's own goes on with another.
  const goesOn = account !== null && !account.partner;
  const start = startOf(backend);
  const [typed, setTyped] = useState(start);
  const set = (more: Partial<typeof start>) => setTyped((all) => ({ ...all, ...more }));
  const words = unit === "usd" ? "dollars a month" : "credits a month";
  const max = { max: unit === "usd" ? 100_000 : 100_000_000 };
  const amount = (value: number | null) => (value === null ? "none" : `${limitAmount(value, unit)} a month`);

  const { failover } = typed;
  const failoverMax = failover ? toAmount(typed.failoverMax) : null;
  const next = {
    name: typed.name.trim() || null,
    limit: toAmount(typed.limit),
    warn: toAmount(typed.warn) ?? USUAL_WARN,
    ...(goesOn ? { failover, failoverMax } : {}),
  };
  const now = { name: backend.name, limit: backend.limit, warn: backend.warn, failover: account?.failover ?? null, failoverMax: account?.failoverMax ?? null };
  const changed = Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== now[key as keyof typeof now]));
  const wrong = amountProblem(typed.limit, max) ?? amountProblem(typed.warn, { min: 1, max: 100 }) ?? (failover ? amountProblem(typed.failoverMax, max) : null);
  const other = others.find((one) => one.id === failover);
  const changes = [
    "name" in changed && `Name: ${next.name ?? `${backendName({ id })}, as before staff named it`}`,
    "limit" in changed && `${partner ? "CTP's limit" : "Limit"}: ${amount(next.limit)}`,
    "warn" in changed && `Warns from ${next.warn}%`,
    "failover" in changed && (other ? `When it's full: goes on with ${backendName(other)}` : "When it's full: it stops"),
    "failoverMax" in changed && failover && `At most for that: ${amount(failoverMax)}`,
  ].filter((change) => typeof change === "string");

  return (
    <ChangeDialog
      why={"limit" in changed || "failoverMax" in changed}
      trigger={<Button variant="outline" size="sm">Edit<span className="sr-only"> {backendName(backend)}</span></Button>}
      title={`Edit ${backendName(backend)}`}
      description="You see what it does to all keys together before it's saved."
      url="/api/admin/router-backends"
      body={Object.keys(changed).length > 0 && !wrong ? { backend: id, set: changed } : null}
      done="Account saved"
      changes={changes}
      onOpen={() => setTyped(start)}
      link={false}
    >
      {(busy) => (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="backend-name">Name</Label>
            <Input id="backend-name" autoComplete="off" maxLength={40} value={typed.name} placeholder={backendName({ id })} onChange={(event) => set({ name: event.target.value })} disabled={busy} aria-describedby="backend-name-about" />
            <p id="backend-name-about" className="text-sm text-muted-foreground">Admins and its owner see it.</p>
          </div>
          <AmountBox id="backend-limit" label={partner ? "CTP's limit" : "Limit"} unit={words} about={partner ? "Empty is no limit. The owner can set one too, and the lower one holds." : "Empty is no limit. When it's reached, everything on this backend stops until the 1st."} value={typed.limit} onChange={(limit) => set({ limit })} rules={max} busy={busy} />
          <AmountBox id="backend-warn" label="Warn from" unit="percent" about="When all keys together could use this much of the limit." value={typed.warn} onChange={(warn) => set({ warn })} rules={{ min: 1, max: 100 }} placeholder={String(USUAL_WARN)} busy={busy} />
          {goesOn && (
            <>
              <PickBox id="backend-failover" label="When it's full" value={typed.failover} onChange={(id) => set({ failover: id })} none="It stops" options={others.map((one) => ({ value: one.id, text: `Go on with ${backendName(one)}` }))} busy={busy} />
              {failover && <AmountBox id="backend-failover-max" label="At most for that" unit={words} about="Empty is no limit of its own. Then the other backend needs a limit, or it doesn't count as room for the keys." value={typed.failoverMax} onChange={(failoverMax) => set({ failoverMax })} rules={max} busy={busy} />}
            </>
          )}
        </>
      )}
    </ChangeDialog>
  );
}
