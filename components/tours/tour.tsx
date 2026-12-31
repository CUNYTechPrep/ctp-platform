"use client";

import { CircleCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ExcuseBox } from "@/components/homework/excuse-box";
import { Button } from "@/components/ui/button";
import type { Excuse } from "@/lib/homework/excuse-state";
import type { Runner } from "@/lib/runner/client";
import { isDone, type StepId, type TourPage } from "@/lib/tours/steps";

import { Wrong } from "./parts";
import { PlatformStops } from "./platform-tour";
import { TeamStops } from "./team-tour";

const WAIT_MS = 20_000;
const UNREACHABLE = "The platform can't be reached right now. Try again in a moment.";

/** Null when it worked. */
async function post(url: string, body: object): Promise<{ page?: TourPage; wrong: string | null }> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(WAIT_MS) }).catch(() => null);
  const answer = (await response?.json().catch(() => null)) as { page?: TourPage; message?: string } | null | undefined;
  return response?.ok && answer ? { page: answer.page, wrong: null } : { wrong: answer?.message ?? UNREACHABLE };
}

/** A tour, with one stop for each thing to look at. `looking` is for a TA or an instructor: they can look, and nothing is saved. */
export function Tour({ itemId, userId, first, excuse, looking = false, makeRunner }: { itemId: string; userId: string; first: TourPage; excuse: Excuse | null; looking?: boolean; /** Stories pass a made-up one. */ makeRunner?: () => Runner }) {
  const router = useRouter();
  const [page, setPage] = useState(first);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<{ step: StepId; text: string } | null>(null);
  const sent = useRef(new Set<StepId>());
  const api = `/api/homework/items/${encodeURIComponent(itemId)}`;
  const { done, steps, turnedIn } = page;
  const has = (step: StepId) => done.includes(step);
  const allDone = isDone(steps, done);
  const over = (...these: StepId[]) => !looking && these.every(has);
  const wrongAt = (...these: StepId[]) => (wrong && these.includes(wrong.step) ? wrong.text : null);

  async function did(step: StepId, answer?: string) {
    // The practice steps can come one right after the other, so each one is sent by itself.
    if (looking || turnedIn || (has(step) && !allDone) || sent.current.has(step)) return;
    sent.current.add(step);
    setBusy(true);
    setWrong(null);
    const result = await post(`${api}/tour`, { openedBy: userId, step, ...(answer !== undefined && { answer }) });
    sent.current.delete(step);
    setBusy(sent.current.size > 0);
    if (result.wrong !== null) return setWrong({ step, text: result.wrong });
    if (!result.page) return;
    const next = result.page;
    // Answers can come in another order than they were sent.
    setPage((now) => ({ ...next, done: [...new Set([...now.done, ...next.done])], turnedIn: next.turnedIn ?? now.turnedIn }));
    // Also so that coming back from a link in a stop shows what's done by now.
    router.refresh();
  }
  async function askExcuse(reason: string | null): Promise<string | null> {
    const { wrong: said } = await post(`${api}/excuse`, { openedBy: userId, reason });
    if (said === null) router.refresh();
    return said;
  }

  const count = steps.filter(has).length;
  const stops = { looking, busy, over, wrongAt, did: (step: StepId, answer?: string) => void did(step, answer) };
  return (
    <div className="grid gap-8">
      {!looking && (turnedIn || steps.length > 0) && (
        <p role="status" className="flex items-start gap-2 font-medium">
          {turnedIn && <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />}
          <span>{turnedIn ? `That's the whole tour. It was turned in ${turnedIn}.` : `${count} of ${steps.length} done. It saves as you go, and the last one turns it in.`}</span>
        </p>
      )}
      <ol className="grid gap-8">
        {page.tour === "TEAM" ? <TeamStops {...stops} page={page} /> : <PlatformStops {...stops} page={page} makeRunner={makeRunner} />}
      </ol>
      {!looking && steps.length === 0 && !turnedIn && <p>You aren&apos;t on a team right now, so there&apos;s nothing to do here. What you did is kept.</p>}
      {!looking && allDone && !turnedIn && (
        // What was left went away, for example because they changed teams.
        <div className="grid gap-2">
          <Button className="w-fit" aria-disabled={busy} onClick={() => stops.did(steps[0]!)}>
            Turn in the tour
          </Button>
          {/* The first stop of the platform tour says it itself. */}
          {page.tour === "TEAM" && <Wrong>{wrongAt(steps[0]!)}</Wrong>}
        </div>
      )}
      {!looking && !turnedIn && steps.length > 0 && <ExcuseBox excuse={excuse} onAsk={askExcuse} />}
    </div>
  );
}
