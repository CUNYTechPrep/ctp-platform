"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

/** Publishing can't be taken back, because fellows may have started, so it asks first. */
export function PublishButton({ versionId, title, sections }: { versionId: string; title: string; /** Where it isn't out yet. */ sections: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState(sections.map(({ id }) => id));
  const router = useRouter();
  // The list changes while the page is open, when one of them gets it.
  const chosen = sections.filter(({ id }) => picked.includes(id)).map(({ id }) => id);

  function show(next: boolean) {
    if (next) {
      setPicked(sections.map(({ id }) => id));
      setProblem(null);
    }
    setOpen(next);
  }

  async function publish() {
    setBusy(true);
    setProblem(null);
    const response = await fetch(`/api/admin/homework/versions/${encodeURIComponent(versionId)}/publish`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sections.length > 0 ? { sectionIds: chosen } : {}) }).catch(() => null);
    const answer = response && !response.ok ? ((await response.json().catch(() => null)) as { message?: string } | null) : null;
    setBusy(false);
    // It may be out even without an answer, and then this button goes away.
    router.refresh();
    if (response?.ok) setOpen(false);
    else setProblem(response ? (answer?.message ?? "It wasn't published. Try again in a moment.") : "The platform didn't answer, so it may or may not be out. Try again in a moment. Publishing twice does no harm.");
  }

  return (
    <Dialog open={open} onOpenChange={show}>
      <DialogTrigger asChild>
        <Button>Publish now</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Publish “{title}” now?</DialogTitle>
          <DialogDescription>Fellows see it right away. You can&apos;t take it back, only publish a newer version. Anyone who already started keeps the version they have.</DialogDescription>
        </DialogHeader>
        {sections.length > 1 && (
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">For</legend>
            {sections.map(({ id, name }) => (
              <Label key={id} className="flex items-center gap-2 font-normal">
                <Checkbox checked={picked.includes(id)} onCheckedChange={(checked) => setPicked(checked === true ? [...picked, id] : picked.filter((one) => one !== id))} disabled={busy} />
                {name}
              </Label>
            ))}
          </fieldset>
        )}
        {sections.length === 1 && <p className="text-sm">For {sections[0]!.name}.</p>}
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Not yet
          </Button>
          <Button onClick={publish} disabled={busy || (sections.length > 0 && chosen.length === 0)}>
            {busy ? "Publishing…" : "Publish now"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
