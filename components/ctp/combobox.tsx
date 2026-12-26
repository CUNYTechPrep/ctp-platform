"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type ComboboxOption = { value: string; /** Small text after it, like a section. */ hint?: string };

const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);
/** Every word they typed starts a word of the option, so "sa ri" finds Samira Rivera. */
export const matches = (option: string, typed: string) => words(typed).every((part) => words(option).some((word) => word.startsWith(part)));

type ComboboxProps = {
  label: string;
  value: string;
  options: ComboboxOption[];
  onChange: (value: string) => void;
  /** Said when nothing in the list fits what they typed, which they can keep. */
  noMatch: string;
  placeholder?: string;
  maxLength?: number;
  readOnly?: boolean;
  autoFocus?: boolean;
  className?: string;
};

/** A text box with a list to pick from. The list narrows as they type, and they can keep something that isn't in it. */
export function Combobox({ label, value, options, onChange, noMatch, placeholder, maxLength, readOnly = false, autoFocus, className }: ComboboxProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  // Until they type, a list they open has everything in it.
  const [typing, setTyping] = useState(false);
  const [active, setActive] = useState(-1);
  const shown = typing ? options.filter((option) => matches(option.value, value)) : options;
  const showList = open && !readOnly;

  useEffect(() => {
    if (showList && active >= 0) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [showList, active]);

  const show = () => {
    if (open || readOnly) return;
    setOpen(true);
    setTyping(false);
    setActive(options.findIndex((option) => option.value === value));
  };
  const pick = (option: ComboboxOption) => {
    onChange(option.value);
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
        onBlur={() => setOpen(false)}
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
          <ul ref={list} id={`${id}-list`} role="listbox" aria-label={label} className="absolute z-50 mt-1 max-h-64 w-full sm:min-w-80 overflow-y-auto rounded-md border border-border bg-popover p-1 text-sm text-popover-foreground shadow-md" onMouseDown={(event) => event.preventDefault()}>
            {shown.map((option, index) => (
              // The keyboard stays in the text box, which moves through these with the arrow keys.
              <li
                key={`${option.value} ${option.hint ?? ""}`}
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
          <p role="status" className="absolute z-50 mt-1 w-full sm:min-w-80 rounded-md border border-border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
            {noMatch}
          </p>
        ))}
    </div>
  );
}
