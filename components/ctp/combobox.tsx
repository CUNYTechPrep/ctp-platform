"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { useOverPage } from "./use-over-page";

export type ComboboxOption = { value: string; /** Tells it apart from another one with the same words. */ id?: string; /** Small text after it, like a section. */ hint?: string; /** Not a name like the others. It's found only from its first letter on, and comes after them. */ last?: boolean };

const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);
/** Every word they typed starts a word of the option, so "sa ri" finds Samira Rivera. */
export const matches = (option: string, typed: string) => words(typed).every((part) => words(option).some((word) => word.startsWith(part)));
/** What fits what they typed so far. */
export function found(options: ComboboxOption[], typed: string): ComboboxOption[] {
  if (!typed.trim()) return options;
  const start = words(typed).join(" ");
  return [...options.filter(({ value, last }) => !last && matches(value, typed)), ...options.filter(({ value, last }) => last && words(value).join(" ").startsWith(start))];
}

type ComboboxProps = {
  label: string;
  value: string;
  options: ComboboxOption[];
  onChange: (value: string) => void;
  /** They picked this one from the list. Without it, a pick is the same as typing the words. */
  onPick?: (option: ComboboxOption) => void;
  /** They went on to something else, so what's in the box is what they mean. */
  onLeave?: () => void;
  /** Said when nothing in the list fits what they typed, which they can keep. */
  noMatch: string;
  placeholder?: string;
  maxLength?: number;
  readOnly?: boolean;
  autoFocus?: boolean;
  className?: string;
};

/** On top of the page, so the browser's own look for that has to go first. */
const OVER = "fixed inset-auto m-0 overflow-y-auto rounded-md border border-border bg-popover text-sm text-popover-foreground shadow-md";

/** A text box with a list to pick from. The list narrows as they type, and they can keep something that isn't in it. */
export function Combobox({ label, value, options, onChange, onPick, onLeave, noMatch, placeholder, maxLength, readOnly = false, autoFocus, className }: ComboboxProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  /** The list, or the line that says nothing fits. */
  const over = useRef<HTMLElement>(null);
  const setOver = (element: HTMLElement | null) => {
    over.current = element;
  };
  const [open, setOpen] = useState(false);
  // Until they type, a list they open has everything in it.
  const [typing, setTyping] = useState(false);
  const [active, setActive] = useState(-1);
  const shown = typing ? found(options, value) : options;
  const showList = open && !readOnly;
  useOverPage(input, over, { open: showList, most: 256, least: 320 });

  useEffect(() => {
    if (showList && active >= 0) over.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [showList, active]);

  const show = () => {
    if (open || readOnly) return;
    setOpen(true);
    setTyping(false);
    setActive(options.findIndex((option) => option.value === value));
  };
  const pick = (option: ComboboxOption) => {
    if (onPick) onPick(option);
    else onChange(option.value);
    setOpen(false);
  };

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!showList) return show();
      const step = event.key === "ArrowDown" ? 1 : -1;
      if (shown.length > 0) setActive(active < 0 && step < 0 ? shown.length - 1 : (active + step + shown.length) % shown.length);
    } else if (event.key === "Enter" && showList) {
      event.preventDefault();
      if (shown[active]) pick(shown[active]);
      else setOpen(false);
    } else if (event.key === "Escape" && showList) {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className={cn("relative", className)}>
      <Input
        ref={input}
        role="combobox"
        aria-label={label}
        aria-expanded={showList && shown.length > 0}
        aria-controls={showList && shown.length > 0 ? `${id}-list` : undefined}
        aria-autocomplete="list"
        aria-activedescendant={showList && shown[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        className="pr-9"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        readOnly={readOnly}
        autoFocus={autoFocus}
        onClick={show}
        onKeyDown={onKeyDown}
        onBlur={() => {
          setOpen(false);
          onLeave?.();
        }}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setTyping(true);
          // Enter takes the first match, once there's something to match.
          setActive(event.target.value.trim() ? 0 : -1);
        }}
      />
      <ChevronDown className="pointer-events-none absolute top-2.5 right-3 size-4 text-muted-foreground" aria-hidden="true" />
      {showList &&
        (shown.length > 0 ? (
          <ul ref={setOver} popover="manual" id={`${id}-list`} role="listbox" aria-label={label} className={cn(OVER, "p-1")} onMouseDown={(event) => event.preventDefault()}>
            {shown.map((option, index) => (
              // The keyboard stays in the text box, which moves through these with the arrow keys.
              <li
                key={`${option.value} ${option.hint ?? ""} ${option.id ?? ""}`}
                id={`${id}-${index}`}
                role="option"
                aria-selected={option.value === value}
                className={cn("flex min-h-9 cursor-pointer items-center justify-between gap-3 rounded-sm px-2 py-1.5", index === active && "bg-accent text-accent-foreground")}
                onMouseMove={() => setActive(index)}
                onClick={() => pick(option)}
              >
                <span className="min-w-0 break-words">{option.value}</span>
                {option.hint && <span className={cn("shrink-0 text-xs", index === active ? "text-accent-foreground" : "text-muted-foreground")}>{option.hint}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p ref={setOver} popover="manual" role="status" className={cn(OVER, "px-3 py-2")}>
            {noMatch}
          </p>
        ))}
    </div>
  );
}
