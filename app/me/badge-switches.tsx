"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";

import { BadgePicture } from "@/components/ctp/fellow-badges";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { Switch } from "@/components/ui/switch";
import type { BadgeToSee } from "@/lib/badges/badges";

/** One switch for each badge they have. Each saves on its own, apart from the form below it. */
export function BadgeSwitches({ badges }: { badges: BadgeToSee[] }) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {badges.map((badge) => (
        // Another level is another switch, set to what's saved.
        <BadgeSwitch key={badge.label} badge={badge} />
      ))}
    </ul>
  );
}

function BadgeSwitch({ badge }: { badge: BadgeToSee }) {
  const router = useRouter();
  const id = useId();
  const [shown, setShown] = useState(badge.shown);
  const [busy, setBusy] = useState(false);

  async function save(next: boolean) {
    setBusy(true);
    setShown(next);
    try {
      const response = await fetch("/api/me/badges", { method: "PUT", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ badge: badge.kind === "LEVEL" ? badge.label : badge.kind, shown: next }) });
      if (response.ok) {
        toast.success(next ? `Your profile shows ${badge.label} now` : `Only you see ${badge.label} now`);
      } else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        setShown(!next);
        toast.error("That wasn't saved", { description: body?.message ?? "Try again in a moment." });
      }
      router.refresh();
    } catch {
      setShown(!next);
      toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex items-center gap-3 py-3">
      <BadgePicture badge={badge} className="size-12" />
      <Label htmlFor={id} className="flex-1">
        Show {badge.label} on my profile
      </Label>
      <Switch id={id} checked={shown} disabled={busy} onCheckedChange={(next) => void save(next)} />
    </li>
  );
}
