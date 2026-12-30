"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import type { RolePick } from "@/lib/team-badges/role-pick";
import type { RoleHolder, RoleMember } from "@/lib/team-badges/roles";

const LEFT = "left";
/** A list can't have an empty value. */
const NOBODY = "nobody";

/** Who has one role in one sprint. It saves as soon as someone is picked. */
export function PickRole({ teamId, sprint, role, holder, people }: { teamId: string; sprint: number; role: { id: string; name: string }; holder: RoleHolder | null; people: RoleMember[] }) {
  const router = useRouter();
  const id = useId();
  const has = holder ? (holder.member ?? LEFT) : "";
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
    const pick: RolePick = { teamId, sprint, role: role.id, member: next || null, seen: has || null };
    try {
      const response = await fetch("/api/me/team-roles", { method: "PUT", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(pick) });
      if (response.ok) toast.success(next ? `${people.find(({ member }) => member === next)?.name} has ${role.name} in Sprint ${sprint}` : `Nobody has ${role.name} in Sprint ${sprint} now`);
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
    <div className="grid gap-1.5">
      <Label htmlFor={id}>
        {role.name}
        <span className="sr-only"> in Sprint {sprint}</span>
      </Label>
      <Select open={open} onOpenChange={setOpen} value={(picked ?? has) || NOBODY} disabled={picked !== null} onValueChange={(next) => void save(next === NOBODY ? "" : next)}>
        <SelectTrigger
          ref={box}
          id={id}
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
          {people.map(({ member, name, you }) => (
            <SelectItem key={member} value={member}>
              {name}
              {you && " (you)"}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
