"use client";

import { Maximize, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";

const HERE = "data-full-screen";

/** A browser only does this right after a press. It can refuse, and an iPhone doesn't have it. Then the page with large text is there all the same. */
async function fillScreen() {
  try {
    await document.documentElement.requestFullscreen?.();
  } catch {
    // It refused.
  }
}

const listen = (onChange: () => void) => {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
};
/** "off" is a browser that has it. Before the page's code has loaded, nobody knows. */
const stateOf = () => (document.fullscreenElement ? "on" : document.fullscreenEnabled ? "off" : "none");

/** Opens a page with large text, and fills the screen with it. That page has `FullScreenControls`. */
export function FullScreenLink({ href }: { href: string }) {
  return (
    <Button asChild variant="outline">
      <Link
        href={href}
        onClick={(event) => {
          // With one of these keys it opens somewhere else, and this page stays as it is.
          if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) void fillScreen();
        }}
      >
        <Maximize aria-hidden="true" /> Show full screen
      </Link>
    </Button>
  );
}

/** The way out of a page with large text, and back to the full screen after Esc. Going to another page with these keeps the full screen, and any other one ends it. */
export function FullScreenControls({ closeHref }: { closeHref: string }) {
  const state = useSyncExternalStore(listen, stateOf, () => "none");
  const pressed = useRef(false);
  const close = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // The button they pressed is gone now.
    if (state === "on" && pressed.current) close.current?.focus();
    pressed.current = false;
  }, [state]);
  useEffect(
    () => () =>
      void setTimeout(() => {
        if (document.fullscreenElement && !document.querySelector(`[${HERE}]`)) void document.exitFullscreen().catch(() => {});
      }),
    [],
  );
  return (
    <div {...{ [HERE]: "" }} className="flex flex-wrap gap-3">
      {state === "off" && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            pressed.current = true;
            void fillScreen();
          }}
        >
          <Maximize aria-hidden="true" /> Show full screen
        </Button>
      )}
      <Button asChild variant="outline">
        <Link ref={close} href={closeHref}>
          <X aria-hidden="true" /> Close
        </Link>
      </Button>
    </div>
  );
}
