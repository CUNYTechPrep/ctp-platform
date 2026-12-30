"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { saysWhy } from "@/lib/admin/audit-note";
import { tokenAmount, type PromptLimit, type TokenLimit } from "@/lib/ai/limit-names";

/** Lets one key send longer prompts than the others. An empty box is the limit for every key. */
export function PromptLimitButton({ routerId, keyName, prompt, general, shared = false }: { /** It holds for the other keys of the same owner too. */ shared?: boolean; routerId: string; keyName: string; prompt: PromptLimit; /** The one for every key. */ general: TokenLimit }) {
  const router = useRouter();
  const start = prompt.own === null ? "" : String(prompt.own);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(start);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const text = typed.trim();
  const value = Number(text);
  const problem = text === "" || (Number.isInteger(value) && value > general.value && value <= general.max) ? null : `Type a whole number over ${general.value.toLocaleString("en-US")}, up to ${general.max.toLocaleString("en-US")}.`;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || problem || text === start || !saysWhy(why)) return;
    setBusy(true);
    try {
      const response = await fetch("/api/admin/router-keys/prompt-limit", { method: "PUT", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ routerId, tokens: text === "" ? null : value, note: why }) });
      if (response.ok) {
        toast.success("Prompt limit saved", { description: "It can take a minute until this table follows." });
        setOpen(false);
      } else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error("Check the limit", { description: body?.message ?? "Try again in a moment." });
      }
      router.refresh();
    } catch {
      toast.error("We couldn't tell if that worked", { description: "Check your connection, then reload the page." });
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
          setTyped(start);
          setWhy("");
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Prompt limit<span className="sr-only"> of key {keyName}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-1">
        <DialogHeader>
          <DialogTitle>Prompt limit of key {keyName}</DialogTitle>
          <DialogDescription>
            One prompt can have {tokenAmount(prompt.limit)} now. Every key can send {tokenAmount(general.value)}. Longer prompts cost a lot more, so raise it only for a key that needs it.{shared && " It holds for all the keys of its owner, because they share their limits."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void save(event)} noValidate className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="own-prompt-limit">Tokens in one prompt</Label>
            <Input id="own-prompt-limit" inputMode="numeric" autoComplete="off" className="w-40" value={typed} onChange={(event) => setTyped(event.target.value)} disabled={busy} aria-invalid={problem ? true : undefined} aria-describedby="own-prompt-limit-about" />
            <p id="own-prompt-limit-about" className={problem ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
              {problem ?? "Leave it empty for the same limit as every key."}
            </p>
          </div>
          <WhyBox value={why} onChange={setWhy} needed disabled={busy} />
          <div>
            <Button type="submit" disabled={busy || problem !== null || text === start || !saysWhy(why)}>
              {busy ? "Saving..." : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
