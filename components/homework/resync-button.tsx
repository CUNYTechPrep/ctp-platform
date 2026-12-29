"use client";

import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ResyncResult } from "@/lib/homework/repo/resync";

type Done = Extract<ResyncResult, { ok: true }>;
const WORDS = { new: "New", changed: "Changed", solution: "Another solution or other right answers" } as const;

/** Brings in what changed in the semester's homework repo, and says what came of it. */
export function ResyncButton({ semesterId, semester }: { semesterId: string; /** "Spring". Null when there's only one to resync. */ semester: string | null }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const router = useRouter();

  async function resync() {
    setBusy(true);
    setDone(null);
    setProblem(null);
    const response = await fetch("/api/admin/homework/resync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ semesterId }) }).catch(() => null);
    const answer = (await response?.json().catch(() => null)) as Done | { message?: string } | null;
    setBusy(false);
    if (response?.ok && answer && "problems" in answer) setDone(answer);
    else setProblem((answer && "message" in answer && answer.message) || "The platform didn't answer, so it may or may not be done. Try again in a moment. Twice does no harm.");
    router.refresh();
  }

  const waits = done?.problems.some((one) => one.waits) ?? false;
  return (
    <section aria-label={semester ? `Homework repo, ${semester}` : "Homework repo"} className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-muted-foreground">Changed something in {semester ? `the ${semester.toLowerCase()} homework repo` : "the homework repo"}? Resync brings it in as drafts. Fellows who started keep what they have.</p>
        <Button variant="outline" onClick={resync} disabled={busy}>
          <RefreshCw className={busy ? "motion-safe:animate-spin" : undefined} aria-hidden="true" /> {busy ? "Resyncing…" : semester ? `Resync ${semester.toLowerCase()}` : "Resync"}
        </Button>
      </div>
      <div aria-live="polite">
        {problem && (
          <Alert variant="destructive">
            <AlertTitle>Nothing came in</AlertTitle>
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        )}
        {done && done.problems.length === 0 && <p className="text-sm">Nothing changed since the last time. It has everything up to commit {done.commit}.</p>}
        {done && done.problems.length > 0 && (
          <div className="grid gap-2 text-sm">
            <p>
              Up to date with commit {done.commit}.{done.same > 0 && ` ${done.same} stayed the same.`}
            </p>
            <ul className="grid gap-1">
              {done.problems.map(({ versionId, week, title, change, waits: waiting }) => (
                <li key={versionId}>
                  <Link href={`/admin/homework/${versionId}`} className="font-medium text-link hover:underline hover:underline-offset-4">
                    Week {week}, {title}
                  </Link>
                  : {WORDS[change]}
                  {waiting && ". It waits for Publish now."}
                </li>
              ))}
            </ul>
            {!waits && <p className="text-muted-foreground">New versions go out with their class, or when you publish them.</p>}
          </div>
        )}
      </div>
    </section>
  );
}
