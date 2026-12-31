import type { ReactNode } from "react";

import { Label } from "@/components/ui/label";
import { CREDIT, CREDITS, type Credit } from "@/lib/pitches/rules";

type Wiring = { id: string; "aria-required": true | undefined; "aria-invalid": boolean; "aria-describedby": string | undefined };

/** A label, its box, and right under it what's wrong with it. */
export function Field({ id, label, hint, error, required, large = false, children }: { id: string; label: string; hint?: string; error?: string; required?: boolean; /** Like the questions with cards beside it. */ large?: boolean; children: (wiring: Wiring) => ReactNode }) {
  const about = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={id} className={large ? "font-heading text-lg font-semibold" : undefined}>{label}</Label>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {children({ id, "aria-required": required || undefined, "aria-invalid": Boolean(error), "aria-describedby": about || undefined })}
      <FieldError id={id} error={error} />
    </div>
  );
}

export function FieldError({ id, error }: { id: string; error?: string }) {
  return error ? (
    <p id={`${id}-error`} className="text-sm text-destructive">
      {error}
    </p>
  ) : null;
}

/** Next to the button that saves it. */
export const NotSaved = ({ button }: { button: string }) => <p className="text-sm text-muted-foreground">This isn&apos;t saved yet. Press {button} to save it.</p>;

/** Something about it that they have to do. */
export const Note = ({ children }: { children: ReactNode }) => <p className="rounded-lg border border-border bg-muted px-4 py-3 text-sm">{children}</p>;

/** After the errors are on the page. */
export const focusOn = (id: string) => window.setTimeout(() => document.getElementById(id)?.focus());

/** Yes, no or not sure, about class credit. */
export function CreditQuestion({ id, question, value, disabled, error, children, onChange }: { id: string; question: string; value: Credit | null; disabled: boolean; error?: string; /** Under the answers. */ children?: ReactNode; onChange: (credit: Credit) => void }) {
  return (
    <fieldset role="radiogroup" aria-required className="grid gap-2" aria-invalid={error ? true : undefined} aria-describedby={error && `${id}-error`}>
      <legend className="mb-1 text-sm font-medium">{question}</legend>
      {CREDITS.map((credit, index) => (
        <label key={credit} className="flex w-fit items-center gap-2 text-sm font-medium">
          <input type="radio" id={index === 0 ? id : undefined} name={id} className="size-4 shrink-0 accent-primary" disabled={disabled} checked={value === credit} onChange={() => onChange(credit)} />
          {CREDIT[credit]}
        </label>
      ))}
      {children}
      <FieldError id={id} error={error} />
    </fieldset>
  );
}
