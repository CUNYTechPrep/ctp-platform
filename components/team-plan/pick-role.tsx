"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import type { RolePick } from "@/lib/team-badges/role-pick";
import type { RoleHolder, RoleMember } from "@/lib/team-badges/roles";
import { calledOf } from "@/lib/team-plan/ready";
import type { NotNow } from "@/lib/team-plan/sprints";

const LEFT = "left";
/** A list can't have an empty value. */
const NOBODY = "nobody";
/** In `has`, for someone who sits it out. */
export const SITS = "Sitting out";

export type Has = { id: string; name: string };
const LIST = new Intl.ListFormat("en", { type: "disjunction" });
const BOTH = new Intl.ListFormat("en");
/** Who can't take it now, in one sentence. */
function notWords(not: readonly NotNow[], people: readonly RoleMember[], sitsOut: boolean) {
  const called = calledOf(people);
  return not.length === 0 ? null : `Not ${LIST.format(not.map(({ member, name, sprint, over }) => `${called(member, name)}, who ${sitsOut ? (over ? "sat out" : "sits out") : over ? "had it" : "has it"} in Sprint ${sprint}`))}`;
}

const hasNow = (some: readonly Has[] = []) => (some.length === 0 ? undefined : some[0]!.name === SITS ? "sits out now" : `has ${BOTH.format(some.map(({ name }) => name))} now`);
/** Who has one role in one sprint, or sits it out. It saves as soon as someone is picked. */
export function PickRole({ teamId, sprint, role, holder, people, not = [], has = {}, keeps = false, sitsOut = false }: { teamId: string; sprint: number; role: { id: string; name: string }; holder: RoleHolder | null; people: RoleMember[]; /** Whose turn it isn't. */ not?: readonly NotNow[]; /** What each person has in this sprint, apart from this. They give it up when they're picked here. */ has?: Record<string, Has[]>; /** Nobody gives anything up: there are fewer people than roles, or the sprint is over. */ keeps?: boolean; sitsOut?: boolean }) {
  const router = useRouter();
  const id = useId();
  const current = holder ? (holder.member ?? LEFT) : "";
  const words = notWords(not, people, sitsOut);
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLButtonElement>(null);
  const saved = useRef(false);
  // It's off while it saves, and that takes the focus away.
  useEffect(() => {
    if (picked !== null || !saved.current) return;
    saved.current = false;
    if (document.activeElement === document.body) box.current?.focus();
  }, [picked]);

  async function save(next: string) {
    setPicked(next);
    const pick: RolePick = { teamId, sprint, role: role.id, member: next || null, seen: current || null, gives: keeps ? [] : (has[next] ?? []).map((one) => one.id) };
    const empty = keeps ? [] : (has[next] ?? []).filter(({ name }) => name !== SITS).map(({ name }) => name);
    try {
      const response = await fetch("/api/me/team-roles", { method: "PUT", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(pick) });
      if (response.ok) toast.success(next ? `${people.find(({ member }) => member === next)?.name} ${sitsOut ? `sits out Sprint ${sprint}` : `has ${role.name} in Sprint ${sprint}`}${empty.length > 0 ? `, and ${BOTH.format(empty)} ${empty.length === 1 ? "is" : "are"} empty now` : ""}` : sitsOut ? `Nobody is picked to sit out Sprint ${sprint} now` : `Nobody has ${role.name} in Sprint ${sprint} now`);
      else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error("Nothing was changed", { description: body?.message ?? "Try again in a moment." });
      }
      // Signed out, a new page would take away what's typed in the plan around this.
      if (response.status !== 401 && response.status < 500) router.refresh();
    } catch {
      toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    } finally {
      saved.current = true;
      setPicked(null);
    }
  }

  return (
    <div className="grid gap-1.5 py-3 sm:grid-cols-[8.5rem_minmax(0,18.75rem)_minmax(0,1fr)] sm:items-center sm:gap-x-5">
      <Label htmlFor={id} className="text-base">
        {role.name}
        <span className="sr-only"> in Sprint {sprint}</span>
      </Label>
      <Select open={open} onOpenChange={setOpen} value={(picked ?? current) || NOBODY} disabled={picked !== null} onValueChange={(next) => void save(next === NOBODY ? "" : next)}>
        <SelectTrigger
          ref={box}
          id={id}
          aria-describedby={words ? `${id}-not` : undefined}
          onKeyDown={(event) => {
            // In a closed list a letter would pick a name, and save it. So it opens the list.
            if (event.key.length !== 1 || event.key === " " || event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            setOpen(true);
          }}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent aria-label={`${role.name} in Sprint ${sprint}`}>
          <SelectItem value={NOBODY}>Nobody yet</SelectItem>
          {holder && holder.member === null && (
            <SelectItem value={LEFT} disabled>
              {holder.name} (not on the team now)
            </SelectItem>
          )}
          {people.map(({ member, name, you }) => {
            const before = not.find((one) => one.member === member);
            // Someone who has it all the same stays in the list as they are.
            const barred = before !== undefined && member !== current;
            return (
              <SelectItem key={member} value={member} disabled={barred} className={barred ? "text-muted-foreground data-[disabled]:opacity-100" : undefined} note={barred ? `${sitsOut ? (before.over ? "sat out" : "sits out") : role.name} in Sprint ${before.sprint}` : hasNow(has[member])}>
                {barred ? <s>{name}</s> : name}
                {you && " (you)"}
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
      {words && <p id={`${id}-not`} className="text-sm text-muted-foreground">{words}</p>}
    </div>
  );
}
