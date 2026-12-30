"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { limitsFrom, TokenLimits, typedLimits } from "@/components/ctp/token-limits";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";

import { send } from "./send";

/** The partner's own limits, in tokens. CTP can set lower ones. */
export function LimitsForm({ short, all, each }: { short: string; all: number | null; each: number | null }) {
  const router = useRouter();
  const start = typedLimits(all, each);
  const [typed, setTyped] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limits = limitsFrom(typed);
  const same = limits !== null && limits.all === all && limits.key === each;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !limits || same) return;
    setBusy(true);
    setError(null);
    const saved = await send("/api/partner/backends", "PUT", { short, limits });
    setBusy(false);
    if (saved.ok) toast.success("Your limits are saved");
    else setError(saved.message);
    router.refresh();
  }

  return (
    <form onSubmit={(event) => void save(event)} noValidate className="grid max-w-2xl gap-4">
      <TokenLimits typed={typed} onType={setTyped} busy={busy} />
      {error && <p role="alert" className="text-sm font-medium">{error}</p>}
      <div><Button type="submit" disabled={busy || !limits || same}>{busy ? "Saving..." : "Save limits"}</Button></div>
    </form>
  );
}
