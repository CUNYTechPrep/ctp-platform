"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import type { RolePick } from "@/lib/team-badges/role-pick";
import type { RoleHolder, RoleMember } from "@/lib/team-badges/roles";

const LEFT = "left";
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** Who has one role in one sprint. It saves as soon as someone is picked. */
export function PickRole({ teamId, sprint, role, holder, people }: { teamId: string; sprint: number; role: { id: string; name: string }; holder: RoleHolder | null; people: RoleMember[] }) {
  const router = useRouter();
  const id = useId();
  const has = holder ? (holder.member ?? LEFT) : "";
  const [picked, setPicked] = useState<string | null>(null);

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
      router.refresh();
    } catch {
      toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    } finally {
      setPicked(null);
    }
  }

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>
        {role.name}
        <span className="sr-only"> in Sprint {sprint}</span>
      </Label>
      <select id={id} className={selectClass} value={picked ?? has} disabled={picked !== null} onChange={(event) => void save(event.target.value)}>
        <option value="">Nobody yet</option>
        {holder && holder.member === null && (
          <option value={LEFT} disabled>
            {holder.name} (not on the team now)
          </option>
        )}
        {people.map(({ member, name, you }) => (
          <option key={member} value={member}>
            {name}
            {you && " (you)"}
          </option>
        ))}
      </select>
    </div>
  );
}
