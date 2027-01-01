"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { saysWhy } from "@/lib/admin/audit-note";
import { goesFor, LEVELS, levelLabel, ROLE_BADGES, roleBadgeLabel, type BadgeChange, type Badges, type Level } from "@/lib/badges/badges";

/** How a change is said in the question, on the button and when it's done. */
function inWords(change: BadgeChange, name: string) {
  if (change.kind !== "LEVEL") {
    const badge = roleBadgeLabel(change.kind);
    return change.give
      ? { title: `Give ${name} the ${badge} badge?`, effect: "They keep the badges they have.", button: `Give ${badge}`, done: `${name} has the ${badge} badge now` }
      : { title: `Take the ${badge} badge away from ${name}?`, effect: "You can give it again later.", button: `Take ${badge} away`, done: `${name} doesn't have the ${badge} badge anymore` };
  }
  const [from, to] = [levelLabel(change.from), levelLabel(change.to)];
  return change.to > change.from
    ? { title: `Give ${name} the ${to} badge?`, effect: `It takes the place of ${from}.`, button: `Give ${to}`, done: `${name} is at ${to} now` }
    : { title: `Move ${name} back to ${to}?`, effect: `This takes ${from} away.`, button: `Move back to ${to}`, done: `${name} is at ${to} now` };
}

/**
 * Pick a badge, then confirm it: nothing is saved before the second step. Someone who isn't
 * a fellow anymore can only have badges taken away. The server checks all of it again.
 */
export function ChangeBadges({ userId, name, badges, isFellow, moveTo }: { userId: string; name: string; badges: Badges; isFellow: boolean; /** Makes it a button for this one level, which starts with the question. */ moveTo?: Level }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [change, setChange] = useState<BadgeChange | null>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const words = change && inWords(change, name);

  async function save() {
    if (!change || !words) return;
    setBusy(true);
    try {
      const response = await fetch("/api/admin/badges", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ userId, change, note: why }) });
      if (response.ok) {
        toast.success(words.done);
      } else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error("Nothing was changed", { description: body?.message ?? "Try again in a moment." });
        // Someone else changed them first. The page shows what they are now, so the question no longer fits.
        if (response.status !== 409) return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page to see their badges." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          setChange(moveTo ? { kind: "LEVEL", from: badges.level, to: moveTo } : null);
          setWhy("");
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        {moveTo ? (
          <Button>Move to {levelLabel(moveTo)}</Button>
        ) : (
          <Button variant="outline" size="sm">
            Change<span className="sr-only"> the badges of {name}</span>
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        {words ? (
          <>
            <DialogHeader>
              <DialogTitle>{words.title}</DialogTitle>
              <DialogDescription>{words.effect} The audit log keeps who did this and when.</DialogDescription>
            </DialogHeader>
            <WhyBox value={why} onChange={setWhy} needed={change?.kind === "LEVEL"} disabled={busy} />
            <DialogFooter className="gap-2">
              <Button variant="ghost" onClick={() => (moveTo ? setOpen(false) : setChange(null))} disabled={busy}>
                Go back
              </Button>
              <Button onClick={() => void save()} disabled={busy || !saysWhy(why, change?.kind === "LEVEL")}>
                {busy ? "Saving..." : words.button}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Badges of {name}</DialogTitle>
              <DialogDescription>Pick one to change. You confirm it before anything is saved.</DialogDescription>
            </DialogHeader>
            <section aria-labelledby="badge-level" className="flex flex-col gap-2">
              <h3 id="badge-level" className="text-sm font-semibold">
                Level
              </h3>
              <div className="flex flex-wrap gap-2">
                {LEVELS.filter((level) => level <= goesFor(badges.level)).map((level) =>
                  level === badges.level ? (
                    <span key={level} className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground">
                      {levelLabel(level)}
                      <span className="sr-only"> is their level now</span>
                    </span>
                  ) : (
                    <Button key={level} variant="outline" disabled={!isFellow && level > badges.level} onClick={() => setChange({ kind: "LEVEL", from: badges.level, to: level })}>
                      {levelLabel(level)}
                    </Button>
                  ),
                )}
              </div>
            </section>
            <section aria-labelledby="badge-roles" className="flex flex-col gap-2">
              <h3 id="badge-roles" className="text-sm font-semibold">
                Role badges
              </h3>
              <ul className="flex flex-col divide-y divide-border">
                {ROLE_BADGES.map((role) => {
                  const has = badges.roles.includes(role);
                  return (
                    <li key={role} className="flex items-center justify-between gap-4 py-2">
                      <span className="text-sm">{roleBadgeLabel(role)}</span>
                      <Button variant="outline" size="sm" disabled={!isFellow && !has} onClick={() => setChange({ kind: role, give: !has })}>
                        {has ? "Take away" : "Give"}
                        <span className="sr-only"> {roleBadgeLabel(role)}</span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
