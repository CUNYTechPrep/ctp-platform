"use client";

import { useId } from "react";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_AUDIT_NOTE } from "@/lib/admin/audit-note";

/** Where staff say why they make a change. It goes in the audit log. Keep the button off until `saysWhy` when a note is needed. */
export function WhyBox({ value, onChange, needed = false, disabled = false, autoFocus = false }: { value: string; onChange: (value: string) => void; needed?: boolean; disabled?: boolean; /** For a step that takes the place of the one with the focus. */ autoFocus?: boolean }) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{needed ? "Why?" : "Why? You can leave this empty"}</Label>
      <Textarea id={id} rows={2} maxLength={MAX_AUDIT_NOTE} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} required={needed} autoFocus={autoFocus} aria-describedby={`${id}-about`} />
      <p id={`${id}-about`} className="text-sm text-muted-foreground">
        {needed && "A few words are enough. "}It stays in the audit log and can&apos;t be changed. Leave out health and other private details.
      </p>
    </div>
  );
}
