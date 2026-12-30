"use client";

import { ChevronDown } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { InMenu } from "@/components/ctp/menu-window";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type ChangeItem = {
  /** What it says in the menu. Each one is there once. */
  text: string;
  /** Stops or removes something. It still asks first. */
  risky?: boolean;
  /** A window that takes `open` from useMenuWindow(), like AskFirst. It starts anew each time. */
  window: ReactNode;
};

/** One button for everything that can change about a row. Each choice opens its window, and closing that goes back to the button. */
export function ChangeMenu({ name, items }: { /** Whose row it is. Only a screen reader gets it. */ name: string; items: (ChangeItem | false | null)[] }) {
  const button = useRef<HTMLButtonElement>(null);
  const chosen = useRef<string | null>(null);
  const [shown, setShown] = useState<{ text: string; time: number } | null>(null);
  const [open, setOpen] = useState(false);
  const there = items.filter((item) => item !== false && item !== null);
  const current = there.find(({ text }) => text === shown?.text);
  if (there.length === 0) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button ref={button} variant="outline" size="sm">
            Change<span className="sr-only"> {name}</span>
            <ChevronDown aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={(event) => {
            // Only now, so the menu doesn't take the focus back from the window.
            const text = chosen.current;
            if (text === null) return;
            chosen.current = null;
            event.preventDefault();
            setShown((before) => ({ text, time: (before?.time ?? 0) + 1 }));
            setOpen(true);
          }}
        >
          {there.map(({ text, risky }) => (
            <DropdownMenuItem key={text} className={risky ? "text-destructive focus:text-destructive" : undefined} onSelect={() => (chosen.current = text)}>
              {text}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {shown && current && (
        <InMenu
          key={shown.time}
          value={{
            open,
            setOpen,
            onCloseAutoFocus: (event) => {
              event.preventDefault();
              button.current?.focus();
            },
          }}
        >
          {current.window}
        </InMenu>
      )}
    </>
  );
}
