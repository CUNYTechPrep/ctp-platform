"use client";

import { useId, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export type ChoiceCard = { value: string; label: string; /** What it means, in a few words. */ detail?: ReactNode; disabled?: boolean };
type Props = {
  /** The question. */
  legend: ReactNode;
  /** How many to pick, or what it changes. */
  about?: ReactNode;
  options: readonly ChoiceCard[];
  /** Down, for options with something to read. Across is for a word or two. */
  down?: boolean;
  disabled?: boolean;
  /** What's wrong with the answer, in words. */
  problem?: string | null;
  className?: string;
};
type One = Props & { many?: false; value: string | null; onChange: (value: string) => void };
type Many = Props & { many: true; value: readonly string[]; onChange: (value: string[]) => void };

/** A question with a few answers, each large enough for a thumb. They're real radio buttons, or checkboxes with `many`. For more than six or so, use a Select or a Combobox. */
export function ChoiceCards(props: One | Many) {
  const { legend, about, options, down = false, disabled = false, problem, className } = props;
  const id = useId();
  const isOn = (value: string) => (props.many ? props.value.includes(value) : props.value === value);
  const pick = (value: string) => {
    if (!props.many) return props.onChange(value);
    const next = props.value.includes(value) ? props.value.filter((one) => one !== value) : [...props.value, value];
    // In the order that they stand in.
    props.onChange(options.map((one) => one.value).filter((one) => next.includes(one)));
  };
  return (
    <fieldset disabled={disabled} aria-describedby={cn(about && `${id}-about`, problem && `${id}-problem`) || undefined} className={cn("grid min-w-0 gap-2", className)}>
      <legend className="mb-1 font-heading text-lg font-semibold">{legend}</legend>
      {about && <p id={`${id}-about`} className="-mt-1 text-sm text-muted-foreground">{about}</p>}
      <div className={cn("gap-2.5", down ? "grid" : "flex flex-wrap")}>
        {options.map(({ value, label, detail, disabled: off }) => (
          <label key={value} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-input bg-card px-4 py-2 text-card-foreground has-checked:border-primary has-checked:bg-primary/8 has-checked:outline-1 has-checked:outline-primary has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background has-disabled:cursor-not-allowed has-disabled:opacity-50">
            <input type={props.many ? "checkbox" : "radio"} name={id} value={value} checked={isOn(value)} disabled={off} onChange={() => pick(value)} className="size-5 shrink-0 accent-primary outline-none" />
            <span className="grid min-w-0">
              <span className="font-medium wrap-anywhere">{label}</span>
              {detail && <span className="text-sm text-muted-foreground">{detail}</span>}
            </span>
          </label>
        ))}
      </div>
      {problem && <p id={`${id}-problem`} role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
    </fieldset>
  );
}
