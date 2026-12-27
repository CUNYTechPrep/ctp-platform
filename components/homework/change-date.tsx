"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Choice = "usual" | "clock" | "hold";
export type ChangeDateProps = {
  /** What it's about, like "Week 3" or the title of an item. */
  what: string;
  target: { week: number } | { itemId: string };
  section: { id: string; name: string };
  /** The other sections where it can still change. */
  others: { id: string; name: string }[];
  /** The time without picking one, in words. Null when that week has no class yet. */
  usual: string | null;
  /** That time has passed, so going back to it would send it out this moment. */
  usualPassed: boolean;
  now: Choice;
  /** The time it goes out now, on the clock in New York. */
  clock: string | null;
};

/** Sets when homework goes out in a section: the start of its class, another time, or not until someone says so. */
export function ChangeDate({ what, target, section, others, usual, usualPassed, now, clock }: ChangeDateProps) {
  const id = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Choice>(now);
  const [typed, setTyped] = useState(clock ?? "");
  const [also, setAlso] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function show(next: boolean) {
    if (busy) return;
    // It starts with what holds now, also after closing it halfway.
    if (next) {
      setChoice(now);
      setTyped(clock ?? "");
      setAlso([]);
      setProblem(null);
    }
    setOpen(next);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (choice === "clock" && !typed) return setProblem("Pick a date and a time.");
    setBusy(true);
    setProblem(null);
    const response = await fetch("/api/admin/homework/dates", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...target, sectionIds: [section.id, ...also], when: choice === "clock" ? { clock: typed } : choice }),
    }).catch(() => null);
    const answer = response && !response.ok ? ((await response.json().catch(() => null)) as { message?: string } | null) : null;
    setBusy(false);
    router.refresh();
    if (response?.ok) setOpen(false);
    else setProblem(answer?.message ?? "The platform didn't answer, so this may or may not be saved. Look at the schedule, and try again in a moment.");
  }

  const aboutWeek = "week" in target;
  return (
    <Dialog open={open} onOpenChange={show}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Change<span className="sr-only"> when {what} goes out in {section.name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-1">
        <DialogHeader>
          <DialogTitle className="break-words">{what}, {section.name}</DialogTitle>
          <DialogDescription>{aboutWeek ? "For everything in this week that doesn't have a time of its own." : "Only for this one. The rest of its week stays as it is."} What&apos;s out already stays out.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void save(event)} noValidate className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-when`}>Goes out</Label>
            <Select value={choice} onValueChange={(value) => setChoice(value as Choice)} disabled={busy}>
              <SelectTrigger id={`${id}-when`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="usual" disabled={usualPassed}>{aboutWeek ? "At the start of class" : "With the rest of its week"}</SelectItem>
                <SelectItem value="clock">At another time</SelectItem>
                <SelectItem value="hold">Not yet, hold it back</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">
              {choice === "usual" && (usual ? `${usual}. When the class moves, this moves too.` : aboutWeek ? "That week has no class date yet. It goes out once it has one." : "That week has no time now, so this waits with it.")}
              {choice === "hold" && "Fellows don't get it until you pick a time or publish it."}
              {choice === "clock" && "The time is New York time."}
            </p>
          </div>
          {choice === "clock" && (
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-clock`}>Date and time</Label>
              <Input id={`${id}-clock`} type="datetime-local" value={typed} onChange={(event) => setTyped(event.target.value)} disabled={busy} className="w-full max-w-64" aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-problem` : undefined} />
            </div>
          )}
          {others.length > 0 && (
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">Also for</legend>
              {others.map((other) => (
                <Label key={other.id} className="flex items-center gap-2 font-normal">
                  <Checkbox checked={also.includes(other.id)} onCheckedChange={(checked) => setAlso(checked === true ? [...also, other.id] : also.filter((one) => one !== other.id))} disabled={busy} />
                  {other.name}
                </Label>
              ))}
            </fieldset>
          )}
          {problem && <p id={`${id}-problem`} role="alert" className="text-sm text-destructive">{problem}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => show(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
