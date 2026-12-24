"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** Publishing can't be taken back, because fellows may have started, so it asks first. */
export function PublishButton({ versionId, title }: { versionId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const router = useRouter();

  async function publish() {
    setBusy(true);
    setProblem(null);
    const response = await fetch(`/api/admin/homework/versions/${encodeURIComponent(versionId)}/publish`, { method: "POST" }).catch(() => null);
    const answer = response && !response.ok ? ((await response.json().catch(() => null)) as { message?: string } | null) : null;
    setBusy(false);
    // It may be out even without an answer, and then this button goes away.
    router.refresh();
    if (response?.ok) setOpen(false);
    else setProblem(response ? (answer?.message ?? "It wasn't published. Try again in a moment.") : "The platform didn't answer, so it may or may not be out. Try again in a moment. Publishing twice does no harm.");
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Publish</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Publish “{title}”?</DialogTitle>
          <DialogDescription>Fellows see it right away. You can&apos;t take it back, only publish a newer version. Anyone who already started keeps the version they have.</DialogDescription>
        </DialogHeader>
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Not yet
          </Button>
          <Button onClick={publish} disabled={busy}>
            {busy ? "Publishing…" : "Publish"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
