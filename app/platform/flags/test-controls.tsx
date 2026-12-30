"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EVENT_CATALOG } from "@/lib/events/catalog";
import { MAX_VERSIONS, OFF, ON, startTestSchema, TEST_DAYS, TEST_METRICS, type FlagTest } from "@/lib/experiments/flag-tests";
import type { Rollout } from "@/lib/experiments/flag-rollout";
import type { Role } from "@/lib/roles";

import { Problem, send } from "./flag-controls";
import { WhoGetsIt } from "./who-gets-it";

const TESTS = "/api/admin/flags/tests";
type Version = { id: number; key: string; weight: string };
/** Shares that are as equal as whole percents can be, and add up to 100. */
const evenly = (versions: Version[]): Version[] => versions.map((version, at) => ({ ...version, weight: String(Math.floor(100 / versions.length) + (at < 100 % versions.length ? 1 : 0)) }));

/** Splits the people a flag reaches between versions. */
export function StartTest({ flag, rollout, seen, onProblem }: { flag: string; rollout: Rollout; seen: string | null; onProblem: (problem: string | null) => void }) {
  const id = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<Version[]>(evenly([{ id: 0, key: OFF, weight: "" }, { id: 1, key: ON, weight: "" }]));
  const [metric, setMetric] = useState<string>(TEST_METRICS[0]!);
  const [days, setDays] = useState(String(TEST_DAYS[1]));
  const [expects, setExpects] = useState("");
  const [percent, setPercent] = useState(String(rollout.enabled ? rollout.percent || 100 : 100));
  const [roles, setRoles] = useState<Role[]>(rollout.enabled ? rollout.roles : ["FELLOW"]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const change = (which: number, to: Partial<Version>) => setVersions(versions.map((version) => (version.id === which ? { ...version, ...to } : version)));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const test = startTestSchema.safeParse({ key: flag, versions: versions.map(({ key, weight }) => ({ key: key.trim(), weight: Number(weight) })), metric, expects, days: Number(days), percent: Number(percent), roles, seen });
    if (!test.success) return setProblem(test.error.issues[0]!.message);
    setBusy(true);
    const wrong = await send("POST", test.data, TESTS);
    setBusy(false);
    setProblem(wrong);
    onProblem(wrong);
    if (wrong === null) setOpen(false);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(to) => {
        if (busy) return;
        setProblem(null);
        onProblem(null);
        setOpen(to);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Start A/B test<span className="sr-only"> of {flag}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Test {flag}</DialogTitle>
            <DialogDescription>People are split between the versions, and each one keeps theirs. Don&apos;t hold back something they need, like a deadline or a grade.</DialogDescription>
          </DialogHeader>
          <fieldset className="grid gap-2" disabled={busy}>
            <legend className="mb-1 text-sm font-medium">Versions</legend>
            <p className="text-sm text-muted-foreground">The first is what the others are compared with. Off is without the feature. Other names are what the code asks for.</p>
            {versions.map((version, at) => (
              <div key={version.id} className="flex flex-wrap items-center gap-2">
                <Input aria-label={`Version ${at + 1}`} required maxLength={30} autoComplete="off" autoCapitalize="none" spellCheck={false} className="w-40 font-mono" value={version.key} onChange={(event) => change(version.id, { key: event.target.value })} />
                <Input aria-label={`Share of version ${at + 1}, in percent`} type="number" inputMode="numeric" min={1} max={99} step={1} required className="w-20" value={version.weight} onChange={(event) => change(version.id, { weight: event.target.value })} />
                <span aria-hidden="true">%</span>
                {versions.length > 2 && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setVersions(evenly(versions.filter((each) => each.id !== version.id)))}>
                    Remove<span className="sr-only"> version {at + 1}</span>
                  </Button>
                )}
              </div>
            ))}
            {versions.length < MAX_VERSIONS && (
              <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setVersions(evenly([...versions, { id: Math.max(...versions.map((version) => version.id)) + 1, key: "", weight: "" }]))}>
                Add a version
              </Button>
            )}
          </fieldset>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-expects`}>What you expect, and why</Label>
            <Textarea id={`${id}-expects`} required maxLength={300} rows={2} value={expects} onChange={(event) => setExpects(event.target.value)} disabled={busy} />
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor={`${id}-metric`}>What it&apos;s judged by</Label>
            <Select value={metric} onValueChange={setMetric} disabled={busy}>
              <SelectTrigger id={`${id}-metric`} className="w-full min-w-0"><SelectValue /></SelectTrigger>
              <SelectContent>
                {TEST_METRICS.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">{EVENT_CATALOG[metric as keyof typeof EVENT_CATALOG].description}</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-days`}>How long</Label>
            <Select value={days} onValueChange={setDays} disabled={busy}>
              <SelectTrigger id={`${id}-days`} className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                {TEST_DAYS.map((each) => <SelectItem key={each} value={String(each)}>{each / 7} weeks</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <WhoGetsIt percent={percent} setPercent={setPercent} roles={roles} setRoles={setRoles} busy={busy} />
          <Problem>{problem}</Problem>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Starting…" : "Start the test"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Ends a test with the version that everyone gets from now on. */
export function StopTest({ flag, test }: { flag: string; test: FlagTest }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function pick(version: string) {
    setBusy(true);
    const wrong = await send("PUT", { key: flag, test: test.id, pick: version }, TESTS);
    setBusy(false);
    setProblem(wrong);
    if (wrong === null) setOpen(false);
    router.refresh();
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(to) => {
        if (busy) return;
        setProblem(null);
        setOpen(to);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Stop the test<span className="sr-only"> of {flag}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Stop the test of {flag}?</DialogTitle>
          <DialogDescription>Pick what everyone it reaches gets from now on. It can&apos;t start again, but you can start a new one.</DialogDescription>
        </DialogHeader>
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap gap-2">
          {test.versions.map(({ key }) => (
            <Button key={key} type="button" variant="outline" disabled={busy} onClick={() => pick(key)}>
              {key === OFF ? "Off, nobody gets it" : `Everyone gets ${key}`}
            </Button>
          ))}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Keep testing</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
