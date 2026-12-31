"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { KeptAnswer, type KeptAnswerProps } from "@/components/homework/kept-answer";
import { Button } from "@/components/ui/button";
import { cameBack, isOld, lastSaveOver } from "@/lib/homework/last-saved";

const TOO_LONG_MS = 6_000;

/**
 * Opens the work only when it's the latest. The Back button brings a page back
 * the way it was first loaded, without what they typed on it, and saving from
 * there is refused. So it gets the page again first.
 */
export function LatestWork({ userId, itemId, updatedAt, reload = () => window.location.reload(), heading, beside, children }: { userId: string; itemId: string; updatedAt: string | null; reload?: () => void; /** The page's title, when it isn't above this already. */ heading?: ReactNode; /** The problem, which they can read while they wait. */ beside?: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<"checking" | "ready" | "slow">(() => (typeof window === "undefined" || !cameBack(userId, itemId) ? "ready" : "checking"));
  const [saveIsOver, setSaveIsOver] = useState(false);
  // Once it's open it stays open. Their next save makes this page's date old, and that's fine.
  if (state !== "ready" && saveIsOver && !isOld(userId, itemId, updatedAt)) setState("ready");
  const waiting = state !== "ready";

  useEffect(() => {
    if (!waiting) return;
    let gone = false;
    void lastSaveOver(userId, itemId).then(() => {
      if (gone) return;
      setSaveIsOver(true);
      if (isOld(userId, itemId, updatedAt)) router.refresh();
    });
    const timer = setTimeout(() => setState((now) => (now === "checking" ? "slow" : now)), TOO_LONG_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [waiting, userId, itemId, updatedAt, router]);

  if (state === "ready") return children;
  const status = (
    <div role="status" className="grid justify-items-start gap-3 rounded-lg border border-border p-4">
      <p>{state !== "slow" ? "Getting your latest work…" : saveIsOver ? "Your latest work isn't here yet. It's saved, and reloading the page gets it." : "Your last change is still being saved. Keep this page open until it is."}</p>
      {/* Not before the save is over, because a reload would end it. */}
      {state === "slow" && saveIsOver && (
        <Button type="button" size="sm" onClick={reload}>
          Reload the page
        </Button>
      )}
    </div>
  );
  return heading || beside ? (
    <div className="grid gap-6">
      {heading}
      {status}
      {beside}
    </div>
  ) : (
    status
  );
}

/** The answer, once it's the latest. */
export function LatestAnswer(props: KeptAnswerProps) {
  return (
    <LatestWork userId={props.userId} itemId={props.itemId} updatedAt={props.updatedAt} heading={props.heading} beside={props.beside}>
      <KeptAnswer {...props} />
    </LatestWork>
  );
}
