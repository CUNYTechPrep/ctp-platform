"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { before, type LateJoiner } from "@/lib/homework/old-work";

import { selectClass } from "../admin/people/select-class";

const pieces = (count: number) => (count === 1 ? "1 piece" : `${count} pieces`);

/** For someone who joined late: excuses them from everything that's still open from before the week they came, or takes that back. The server counts again. */
export function ExcuseOldWork({ userId, name, late: { work, weeks, given } }: { userId: string; name: string; late: LateJoiner }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState<"excuse" | "take-back" | null>(null);
  const [joined, setJoined] = useState<number | null>(null);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const { count, refused } = before(work, joined ?? 0);

  async function save(change: { joined: number | null; seen: number; refused?: number }, done: string) {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/homework-excuses", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ userId, ...change, note: why }) });
      if (response.ok) toast.success(done);
      else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error("Nothing was changed", { description: body?.message ?? "Try again in a moment." });
        // The page shows what's there now, so the number in the question no longer fits.
        if (response.status !== 409) return;
      }
      setOpen(null);
      router.refresh();
    } catch {
      toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    } finally {
      setBusy(false);
    }
  }
  const dialog = (which: "excuse" | "take-back") => ({
    open: open === which,
    onOpenChange: (next: boolean) => {
      if (busy) return;
      setJoined(null);
      setWhy("");
      setOpen(next ? which : null);
    },
  });

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {weeks.length > 0 && (
        <Dialog {...dialog("excuse")}>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm">
              They joined late
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Excuse {name} from what was due before they joined?</DialogTitle>
              <DialogDescription>It isn&apos;t missing anymore, and it doesn&apos;t hold up a promotion. They can still turn it in, and it won&apos;t be late.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-joined`}>They joined in</Label>
              <select id={`${id}-joined`} className={selectClass} value={joined ?? ""} disabled={busy} onChange={({ target: { value } }) => setJoined(value ? Number(value) : null)}>
                <option value="">Pick a week</option>
                {weeks.map((week) => (
                  <option key={week} value={week}>
                    Week {week}
                  </option>
                ))}
              </select>
              <p role="status" className="text-sm text-muted-foreground">
                {joined === null ? "Work from that week on stays." : `${pieces(count)} from before Week ${joined} ${count === 1 ? "is" : "are"} still open.`}
                {refused > 0 && ` ${refused} of them got a no before. This says yes to ${refused === 1 ? "that one" : "those"} too.`}
              </p>
            </div>
            <WhyBox value={why} onChange={setWhy} disabled={busy} />
            <DialogFooter className="gap-2">
              <Button variant="ghost" onClick={() => setOpen(null)} disabled={busy}>
                Go back
              </Button>
              <Button onClick={() => void save({ joined, seen: count, refused }, `${name} is excused from ${pieces(count)}`)} disabled={busy || count === 0}>
                {busy ? "Saving..." : count > 0 ? `Excuse ${pieces(count)}` : "Excuse"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {given > 0 && (
        <>
          <p className="text-sm">Excused at once: {pieces(given)}.</p>
          <Dialog {...dialog("take-back")}>
            <DialogTrigger asChild>
              <Button variant="ghost" size="sm">
                Take back<span className="sr-only"> what was excused at once</span>
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Take back the excuse for {pieces(given)}?</DialogTitle>
                <DialogDescription>{given === 1 ? "It's" : "They're"} open again, and missing once past due. What {name} asked about themselves stays excused.</DialogDescription>
              </DialogHeader>
              <WhyBox value={why} onChange={setWhy} disabled={busy} />
              <DialogFooter className="gap-2">
                <Button variant="ghost" onClick={() => setOpen(null)} disabled={busy}>
                  Go back
                </Button>
                <Button onClick={() => void save({ joined: null, seen: given }, `${name} isn't excused from ${given === 1 ? "that" : "those"} anymore`)} disabled={busy}>
                  {busy ? "Saving..." : "Take it back"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}
