"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dollars } from "@/lib/ai/code-use";

const MOST = 100_000;

/** The one thing an owner can change. It's saved whatever the keys add up to, and says so when that's more. */
export function OwnerLimitForm({ account, limit, ctpLimit }: { account: string; limit: number | null; ctpLimit: number | null }) {
  const router = useRouter();
  const start = limit === null ? "" : String(limit);
  const [typed, setTyped] = useState(start);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<{ limit: number | null; tooLow: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const text = typed.trim();
  const value = text === "" ? null : Number(text);
  const problem = value !== null && !(value >= 0 && value <= MOST) ? "Type an amount from 0 to 100,000." : null;
  const same = text === (saved ? (saved.limit === null ? "" : String(saved.limit)) : start);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || problem || same) return;
    setBusy(true);
    setSaved(null);
    setError(null);
    try {
      const response = await fetch("/api/partner/limit", { method: "PUT", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ account, limit: value }) });
      const answer = (await response.json().catch(() => null)) as { tooLow?: boolean; message?: string } | null;
      if (response.ok) setSaved({ limit: value, tooLow: answer?.tooLow === true });
      else setError(answer?.message ?? "That didn't work. Try again in a moment.");
      router.refresh();
    } catch {
      setError("We couldn't tell if that worked. Check your connection, then reload the page.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void save(event)} noValidate className="grid max-w-prose gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="owner-limit">Dollars a month</Label>
        <div className="flex gap-2">
          <Input id="owner-limit" inputMode="decimal" autoComplete="off" className="w-36" placeholder="No limit" value={typed} onChange={(event) => setTyped(event.target.value)} disabled={busy} aria-invalid={problem ? true : undefined} aria-describedby="owner-limit-about" />
          <Button type="submit" disabled={busy || problem !== null || same}>{busy ? "Saving..." : "Save"}</Button>
          <HelpIcon about="your monthly limit" className="-ml-1" />
        </div>
        <p id="owner-limit-about" className={problem ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{problem ?? "Leave it empty for no limit of your own."}</p>
      </div>
      <div role="status" className="grid gap-2 text-sm">
        {saved && (
          <>
            <p className="font-medium">{saved.limit === null ? "Saved. You have no limit of your own now." : `Saved. Your limit is ${dollars(saved.limit)} a month now.`}</p>
            {saved.tooLow && <p>The limits of the fellows&apos; keys add up to more than that, so spending stops there. Please contact CTP to adjust the limits of the keys.</p>}
            {saved.limit !== null && ctpLimit !== null && ctpLimit < saved.limit && <p>CTP&apos;s limit of {dollars(ctpLimit)} is lower, so that one holds.</p>}
          </>
        )}
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </form>
  );
}
