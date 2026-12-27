"use client";

import { Play, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

/** Only one plays at a time, on the whole page. */
let stopLast: (() => void) | null = null;

/** Plays a voice's sample. It's loaded from ElevenLabs once someone presses it, and not before. */
export function Sample({ url, name }: { url: string; name: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<"still" | "playing" | "failed">("still");
  useEffect(() => {
    const element = audio.current;
    return () => element?.pause();
  }, []);

  async function press() {
    const element = audio.current!;
    if (state === "playing") {
      element.pause();
      return;
    }
    stopLast?.();
    stopLast = () => element.pause();
    element.currentTime = 0;
    setState("playing");
    try {
      await element.play();
    } catch (error) {
      // Stopping it before it started isn't a problem.
      setState(error instanceof DOMException && error.name === "AbortError" ? "still" : "failed");
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button type="button" variant="outline" size="sm" onClick={() => void press()} aria-label={`${state === "playing" ? "Stop" : "Listen to"} ${name}`}>
        {state === "playing" ? <Square aria-hidden /> : <Play aria-hidden />}
        {state === "playing" ? "Stop" : "Listen"}
      </Button>
      <span role="status" className="text-sm text-muted-foreground">{state === "failed" && "This sample doesn't play."}</span>
      <audio ref={audio} src={url} preload="none" onPause={() => setState("still")} onEnded={() => setState("still")} />
    </span>
  );
}
