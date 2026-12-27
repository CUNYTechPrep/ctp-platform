"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { LIMIT_NAMES, limitAmount, PERIODS, type KeyPart, type RouterLimit } from "@/lib/ai/limit-names";

import { AmountBox, amountProblem, fromAmount, toAmount } from "./amount-box";
import { ChangeDialog } from "./change-dialog";

/** Gives one key limits of its own. An empty box is the limit for every key. */
export function KeyLimitsButton({ routerId, keyName, parts, general, shared = false }: { /** Other keys of the same owner spend these limits too. */ shared?: boolean; routerId: string; keyName: string; parts: KeyPart[]; /** The ones for every key. */ general: RouterLimit[] }) {
  const rows = parts.flatMap(({ name, limit, own }) => {
    const all = general.find((one) => one.name === name);
    return all ? [{ name, all, own: own ? limit : null }] : [];
  });
  const start = Object.fromEntries(rows.map(({ name, own }) => [name, fromAmount(own)]));
  const [typed, setTyped] = useState<Record<string, string>>(start);
  const rules = ({ max, unit }: RouterLimit) => ({ max, whole: unit === "credits" });
  const words = (value: number | null, { unit, period }: RouterLimit) => (value === null ? "no limit of its own" : value === 0 ? "turned off" : `${limitAmount(value, unit)} ${PERIODS[period]}`);
  const changed = rows.filter(({ name }) => (typed[name] ?? "").trim() !== start[name]);
  const wrong = rows.some(({ name, all }) => amountProblem(typed[name] ?? "", rules(all)));
  const limits = Object.fromEntries(changed.map(({ name }) => [name, toAmount(typed[name] ?? "")]));
  return (
    <ChangeDialog
      why
      trigger={<Button variant="outline" size="sm">Limits<span className="sr-only"> of key {keyName}</span></Button>}
      title={`Limits of key ${keyName}`}
      description={`${shared ? "For all the keys of its owner together, because they share their limits" : "For this key alone"}, in place of the limits for every key. Leave a box empty for those.`}
      url="/api/admin/router-keys/limits"
      body={changed.length > 0 && !wrong ? { routerId, limits } : null}
      done="Limits saved"
      changes={changed.map(({ name, all }) => `${LIMIT_NAMES[name]}: ${limits[name] === null ? `${words(all.value, all)}, like every key` : words(limits[name] ?? null, all)}`)}
      onOpen={() => setTyped(start)}
    >
      {(busy) => rows.map(({ name, all }) => <AmountBox key={name} id={`own-${name}`} label={LIMIT_NAMES[name]} unit={`${all.unit === "usd" ? "dollars" : "credits"} ${PERIODS[all.period]}`} about={`Every key: ${words(all.value, all)}`} placeholder="Every key's" value={typed[name] ?? ""} onChange={(text) => setTyped((before) => ({ ...before, [name]: text }))} rules={rules(all)} busy={busy} />)}
    </ChangeDialog>
  );
}
