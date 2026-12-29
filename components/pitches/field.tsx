import type { ReactNode } from "react";

import { Label } from "@/components/ui/label";

type Wiring = { id: string; "aria-required": true | undefined; "aria-invalid": boolean; "aria-describedby": string | undefined };

/** A label, its box, and right under it what's wrong with it. */
export function Field({ id, label, hint, error, required, children }: { id: string; label: string; hint?: string; error?: string; required?: boolean; children: (wiring: Wiring) => ReactNode }) {
  const about = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={id}>{label}</Label>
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

/** After the errors are on the page. */
export const focusOn = (id: string) => window.setTimeout(() => document.getElementById(id)?.focus());
