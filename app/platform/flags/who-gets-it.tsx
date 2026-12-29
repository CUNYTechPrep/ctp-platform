"use client";

import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/roles";

/** The share of people and the roles, for a rollout and for a test. */
export function WhoGetsIt({ percent, setPercent, roles, setRoles, busy }: { percent: string; setPercent: (percent: string) => void; roles: Role[]; setRoles: (roles: Role[]) => void; busy: boolean }) {
  const id = useId();
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-percent`}>Share of people, in percent</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input id={`${id}-percent`} type="number" inputMode="numeric" min={1} max={100} step={1} required className="w-24" value={percent} onChange={(event) => setPercent(event.target.value)} disabled={busy} />
          {[10, 25, 50, 100].map((share) => (
            <Button key={share} type="button" variant="outline" size="sm" disabled={busy} onClick={() => setPercent(String(share))}>
              {share}%
            </Button>
          ))}
        </div>
      </div>
      <fieldset className="grid gap-2" disabled={busy}>
        <legend className="mb-1 text-sm font-medium">Only for these roles</legend>
        <p className="text-sm text-muted-foreground">Leave them all empty for every role.</p>
        <div className="grid grid-cols-2 gap-2">
          {ROLES.map((role) => (
            <Label key={role} className="flex items-center gap-2 font-normal">
              <Checkbox checked={roles.includes(role)} onCheckedChange={(checked) => setRoles(checked === true ? [...roles, role] : roles.filter((each) => each !== role))} />
              {ROLE_LABELS[role]}
            </Label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
