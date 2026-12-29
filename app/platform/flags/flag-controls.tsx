"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isForAll, rolloutInWords, type Rollout } from "@/lib/experiments/flag-rollout";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/roles";

const NO_ANSWER = "The platform didn't answer, so look at the flag before you try again.";

/** Null when it worked, and otherwise what went wrong. */
async function send(method: "POST" | "PUT", body: object): Promise<string | null> {
  const response = await fetch("/api/admin/flags", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (response?.ok) return null;
  const answer = (await response?.json().catch(() => null)) as { message?: string } | null;
  return answer?.message ?? NO_ANSWER;
}

const Problem = ({ children }: { children: string | null }) => (children ? <p role="alert" className="text-sm text-destructive">{children}</p> : null);

/** Off in one press, for when something breaks. Turning it on asks for whom, and asks again before it's for everyone. */
export function FlagControls({ flag: { key, rollout, updatedAt } }: { flag: { key: string; rollout: Rollout; updatedAt: Date } }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function turnOff() {
    setBusy(true);
    setProblem(await send("PUT", { key, off: true }));
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {rollout.enabled && (
          <Button variant="destructive" size="sm" disabled={busy} onClick={turnOff}>
            {busy ? "Turning off…" : "Turn off"}
            <span className="sr-only"> {key}</span>
          </Button>
        )}
        <ChangeRollout key={updatedAt.toISOString()} flag={key} rollout={rollout} seen={updatedAt.toISOString()} />
      </div>
      <Problem>{problem}</Problem>
    </div>
  );
}

function ChangeRollout({ flag, rollout, seen }: { flag: string; rollout: Rollout; seen: string }) {
  const id = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [percent, setPercent] = useState(String(rollout.percent || 10));
  const [roles, setRoles] = useState<Role[]>(rollout.roles);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const next: Rollout = { enabled: true, percent: Number(percent), roles: ROLES.filter((role) => roles.includes(role)) };
  const fits = Number.isInteger(next.percent) && next.percent >= 1 && next.percent <= 100;
  const doIt = rollout.enabled ? "Save" : "Turn on";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isForAll(next) && !isForAll(rollout) && !asking) return setAsking(true);
    setBusy(true);
    const wrong = await send("PUT", { key: flag, percent: next.percent, roles: next.roles, seen });
    setBusy(false);
    setAsking(false);
    setProblem(wrong);
    if (wrong === null) setOpen(false);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(to) => {
        if (busy) return;
        setAsking(false);
        setProblem(null);
        setPercent(String(rollout.percent || 10));
        setRoles(rollout.roles);
        setOpen(to);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {rollout.enabled ? "Change rollout" : "Turn on"}
          <span className="sr-only"> {flag}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{asking ? `Turn ${flag} on for everyone?` : `Who gets ${flag}`}</DialogTitle>
            <DialogDescription>{asking ? "Everyone gets it right away, also visitors who aren't signed in." : "It works right away. The same people keep it when you raise the share."}</DialogDescription>
          </DialogHeader>
          {!asking && (
            <>
              <div className="grid gap-2">
                <Label htmlFor={`${id}-percent`}>Share of people, in percent</Label>
                <div className="flex flex-wrap items-center gap-2">
                  <Input id={`${id}-percent`} type="number" inputMode="numeric" min={1} max={100} step={1} required className="w-24" value={percent} onChange={(event) => setPercent(event.target.value)} disabled={busy} />
                  {[10, 25, 50, 100].map((share) => (
                    <Button key={share} type="button" variant="outline" size="sm" disabled={busy} onClick={() => setPercent(String(share))}>
                      {share}%
                    </Button>
                  ))}
                </div>
              </div>
              <fieldset className="grid gap-2" disabled={busy}>
                <legend className="mb-1 text-sm font-medium">Only for these roles</legend>
                <p className="text-sm text-muted-foreground">Leave them all empty for every role.</p>
                <div className="grid grid-cols-2 gap-2">
                  {ROLES.map((role) => (
                    <Label key={role} className="flex items-center gap-2 font-normal">
                      <Checkbox checked={roles.includes(role)} onCheckedChange={(checked) => setRoles(checked === true ? [...roles, role] : roles.filter((each) => each !== role))} />
                      {ROLE_LABELS[role]}
                    </Label>
                  ))}
                </div>
              </fieldset>
              {fits && <p className="text-sm">After this: <strong className="font-medium">{rolloutInWords(next)}</strong></p>}
            </>
          )}
          <Problem>{problem}</Problem>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => (asking ? setAsking(false) : setOpen(false))}>
              {asking ? "Back" : "Cancel"}
            </Button>
            <Button type="submit" disabled={busy || !fits}>
              {busy ? "Saving…" : asking ? "Turn on for everyone" : doIt}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A new flag is off, so nothing changes until someone turns it on. */
export function AddFlag() {
  const id = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const wrong = await send("POST", { key: form.get("key"), description: form.get("description") });
    setBusy(false);
    setProblem(wrong);
    if (wrong === null) setOpen(false);
    router.refresh();
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(to) => {
        setProblem(null);
        setOpen(to);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">Add a flag</Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Add a flag</DialogTitle>
            <DialogDescription>Use the name that the code asks for. It starts off.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-key`}>Name</Label>
            <Input id={`${id}-key`} name="key" required maxLength={60} pattern="[a-z][a-z0-9_]{2,59}" autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby={`${id}-about`} />
            <p id={`${id}-about`} className="text-sm text-muted-foreground">Small letters, digits and _, with the feature first, like events_waitlist.</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-description`}>What it turns on</Label>
            <Input id={`${id}-description`} name="description" required maxLength={200} autoComplete="off" />
          </div>
          <Problem>{problem}</Problem>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Adding…" : "Add"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
