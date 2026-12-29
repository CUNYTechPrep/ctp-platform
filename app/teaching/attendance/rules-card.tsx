"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { rulesSchema, type ClassRules } from "@/lib/attendance/marks";

export type RulesOfSection = ClassRules & { sectionId: string; /** An instructor. A TA only reads them. */ mayChange: boolean };

function NumberBox({ label, about, unit, value, max, onChange }: { label: string; about: string; unit: string; value: string; max: number; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input id={id} type="number" inputMode="numeric" min={0} max={max} step={1} required value={value} onChange={(event) => onChange(event.target.value)} aria-describedby={`${id}-about`} className="w-24" />
        <span className="text-sm">{unit}</span>
      </div>
      <p id={`${id}-about`} className="text-sm text-muted-foreground">
        {about}
      </p>
    </div>
  );
}

/** When someone is late, and when a camera counts as off, for the marks that come from a meeting. */
export function RulesCard({ rules: { sectionId, mayChange, ...rules } }: { rules: RulesOfSection }) {
  const router = useRouter();
  const [late, setLate] = useState(String(rules.lateAfter));
  const [camera, setCamera] = useState(String(rules.cameraShare));
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const number = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : Number.NaN);
  const wanted = rulesSchema.safeParse({ lateAfter: number(late), cameraShare: number(camera) });

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!wanted.success) return setSaid({ ok: false, text: "Type 0 to 60 minutes, and 0 to 100 percent." });
    setBusy(true);
    setSaid(null);
    const response = await fetch("/api/teaching/attendance/rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sectionId, ...wanted.data }) }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { message?: string } | null | undefined;
    setBusy(false);
    setSaid(response?.ok ? { ok: true, text: "Saved." } : { ok: false, text: response && response.status < 500 && body?.message ? body.message : "We couldn't tell if that was saved. Try it again." });
    if (response?.ok) router.refresh();
  }

  return (
    <section aria-labelledby="rules" className="mt-8 grid gap-4 rounded-lg border border-border bg-card p-4">
      <div className="grid gap-1">
        <h2 id="rules" className="font-heading text-xl font-semibold">
          What a meeting marks
        </h2>
        <p className="text-sm text-muted-foreground">For the remote classes of this section, once a meeting is connected. You can change every mark before you confirm the class.</p>
      </div>
      {mayChange ? (
        <form noValidate onSubmit={(event) => void save(event)} className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberBox label="Late after" unit="minutes" about="Counted from the start of class." max={60} value={late} onChange={setLate} />
            <NumberBox label="Camera on for at least" unit="% of the time" about="Less than this is Camera off. With 0 no camera is marked." max={100} value={camera} onChange={setCamera} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="outline" disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </Button>
            <p role={said && !said.ok ? "alert" : "status"} className={said && !said.ok ? "text-sm font-medium text-destructive" : "text-sm text-muted-foreground"}>
              {said?.text}
            </p>
          </div>
        </form>
      ) : (
        <p>
          Late after {rules.lateAfter} {rules.lateAfter === 1 ? "minute" : "minutes"}. {rules.cameraShare > 0 ? `Camera off when it was on for less than ${rules.cameraShare}% of the time.` : "Cameras aren't marked."} An instructor can change this.
        </p>
      )}
    </section>
  );
}
