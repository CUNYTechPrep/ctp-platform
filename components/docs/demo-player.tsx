"use client";

import { Check, Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from "react";

import { doStep, pause, type Step } from "@/components/docs/demo-steps";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const BETWEEN_STEPS_MS = 1_400;
const LESS_MOTION = "(prefers-reduced-motion: reduce)";

function listen(changed: () => void) {
  const query = matchMedia(LESS_MOTION);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}

/**
 * Shows how something is used, step by step, in the real thing with made-up
 * data. It never starts by itself. Someone who asked for less motion steps
 * through it instead. The scene is `inert`, so the list of steps has to say
 * everything that happens.
 */
export function DemoPlayer({ title, steps, scene: Scene }: { title: string; steps: Step[]; /** Gets no server: whatever it shows is made up. */ scene: ComponentType }) {
  const still = useSyncExternalStore(listen, () => matchMedia(LESS_MOTION).matches, () => false);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [lost, setLost] = useState(false);
  const [take, setTake] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  /** Goes up when something new takes over, and whatever was going stops. */
  const turn = useRef(0);
  useEffect(
    () => () => {
      turn.current += 1;
    },
    [],
  );
  const finished = at === steps.length;

  async function run(from: number, { all }: { all: boolean }) {
    const mine = ++turn.current;
    const going = () => turn.current === mine;
    setPlaying(all);
    setLost(false);
    for (let next = from; next < steps.length; next += 1) {
      const done = await doStep(stage.current!, steps[next]!, { letters: all, going });
      // A press that went through counts, also when they paused right after it.
      if (done) setAt(next + 1);
      if (!going()) return;
      if (!done) setLost(true);
      if (!done || !all) break;
      if (next + 1 < steps.length) await pause(BETWEEN_STEPS_MS);
      if (!going()) return;
    }
    setPlaying(false);
  }

  function stop() {
    turn.current += 1;
    setPlaying(false);
  }

  function startOver() {
    stop();
    setAt(0);
    setLost(false);
    setTake((now) => now + 1);
  }

  return (
    <section aria-label={title} className="my-6 grid gap-4 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{title}</p>
          <p className="text-sm text-muted-foreground">Made up. Nothing here is saved or sent.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!still && !finished && (
            <Button type="button" size="sm" onClick={() => (playing ? stop() : void run(at, { all: true }))}>
              {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />} {playing ? "Pause" : "Play"}
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" disabled={finished || playing} onClick={() => void run(at, { all: false })}>
            <StepForward aria-hidden="true" /> Next step
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={at === 0 && !playing} onClick={startOver}>
            <RotateCcw aria-hidden="true" /> Start over
          </Button>
        </div>
      </div>
      <ol className="grid gap-1 text-sm">
        {steps.map(({ says }, index) => (
          <li key={index} aria-current={index === at ? "step" : undefined} className={cn("flex gap-2 rounded-md px-2 py-1", index === at && "bg-accent text-accent-foreground")}>
            <span className="w-4 shrink-0 font-semibold tabular-nums">
              {index < at ? <Check className="mt-0.5 size-4" aria-hidden="true" /> : `${index + 1}.`}
              {index < at && <span className="sr-only">Done:</span>}
            </span>
            {says}
          </li>
        ))}
      </ol>
      {lost && (
        <p role="alert" className="text-sm text-destructive">
          This example lost its place. Start over to see it again.
        </p>
      )}
      <div ref={stage} key={take} inert className="min-w-0 rounded-lg border border-dashed border-border p-3">
        <Scene />
      </div>
    </section>
  );
}
