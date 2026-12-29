"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { backendName, ownerMark, type Backend, type OwnedBy } from "@/lib/ai/backends";
import { limitAmount } from "@/lib/ai/limit-names";

import { AmountBox, amountProblem, fromAmount, toAmount } from "../amount-box";
import { ChangeDialog } from "../change-dialog";
import { PickBox } from "../pick-box";

const RULES = { min: 1, max: 100_000 };

/** For Admins: a staff member's backend goes on with one of CTP's when it's full, up to a maximum that CTP pays. */
export function StaffFailover({ backend, owned, others }: { backend: Backend; owned: OwnedBy; /** CTP's own that work now. */ others: Backend[] }) {
  const { id, unit, holds, account } = backend;
  const name = backendName(backend);
  const now = { failover: account?.failover ?? null, max: account?.failoverMax ?? null };
  const start = { failover: now.failover, max: fromAmount(now.max) };
  const [typed, setTyped] = useState(start);
  const { failover } = typed;
  const max = toAmount(typed.max);
  const other = others.find((one) => one.id === failover);
  const changed = failover !== now.failover || (failover !== null && max !== now.max);
  const ready = changed && (failover === null || (owned.kind === "STAFF" && other !== undefined && max !== null && !amountProblem(typed.max, RULES)));
  const changes = other
    ? [
        `When it's full: goes on with ${backendName(other)}`,
        `CTP pays for that, up to ${limitAmount(max ?? 0, unit)} a month`,
        holds === null ? "It has no limit, so it's never full until its owner sets one" : `Full is ${limitAmount(holds, unit)} a month. Its owner can change that`,
        "This stops when it gets another owner",
      ]
    : ["When it's full: it stops", "CTP doesn't pay for it anymore"];
  return (
    <ChangeDialog
      why
      trigger={<Button variant="outline" size="sm">When it&apos;s full<span className="sr-only"> for {name}</span></Button>}
      title={`When ${name} is full`}
      description="It can go on with one of CTP's backends, and CTP pays from there. Its owner sees this and can't change it."
      url="/api/admin/staff-failover"
      body={ready ? { backend: id, set: failover === null ? null : { failover, failoverMax: max }, seen: ownerMark(owned) } : null}
      done="Backend saved"
      changes={changes}
      onOpen={() => setTyped(start)}
      link={false}
    >
      {(busy) => (
        <>
          <PickBox id="staff-failover" label="When it's full" value={failover} onChange={(next) => setTyped((all) => ({ ...all, failover: next }))} none="It stops" options={owned.kind === "STAFF" ? others.map((one) => ({ value: one.id, text: `Go on with ${backendName(one)}` })) : []} busy={busy} />
          {failover && <AmountBox id="staff-failover-max" label="The most CTP pays" unit="dollars a month" about="Needed. After that it stops until the 1st." value={typed.max} onChange={(next) => setTyped((all) => ({ ...all, max: next }))} rules={RULES} busy={busy} />}
        </>
      )}
    </ChangeDialog>
  );
}
