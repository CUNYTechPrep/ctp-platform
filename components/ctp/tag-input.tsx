"use client";

import { useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Tag-style input: Enter or comma adds the typed text, Backspace on an empty
// field removes the last tag, each tag has a remove button. Controlled by the
// parent (react-hook-form's field value). Accepts id and aria props from FormControl.
export function TagInput({
  value,
  onChange,
  placeholder,
  maxTags,
  maxLength,
  id,
  disabled,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  className,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  maxTags?: number;
  maxLength?: number;
  id?: string;
  disabled?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState("");
  const full = maxTags !== undefined && value.length >= maxTags;

  function add(raw: string) {
    const tag = raw.trim();
    if (!tag || full) return;
    if (value.some((existing) => existing.toLowerCase() === tag.toLowerCase())) {
      setDraft("");
      return;
    }
    onChange([...value, tag]);
    setDraft("");
  }

  function remove(index: number) {
    onChange(value.filter((_, i) => i !== index));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      add(draft);
    } else if (event.key === "Backspace" && draft === "" && value.length > 0) {
      remove(value.length - 1);
    }
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Skills added">
          {value.map((tag, index) => (
            <li key={`${tag}-${index}`}>
              <Badge variant="secondary" className="gap-1 pr-1">
                <span>{tag}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-5 rounded-full"
                  onClick={() => remove(index)}
                  disabled={disabled}
                  aria-label={`Remove ${tag}`}
                >
                  <X aria-hidden="true" className="size-3" />
                </Button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      <Input
        id={id}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => add(draft)}
        placeholder={full ? `Up to ${maxTags} skills` : placeholder}
        maxLength={maxLength}
        disabled={disabled || full}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        autoComplete="off"
      />
    </div>
  );
}
