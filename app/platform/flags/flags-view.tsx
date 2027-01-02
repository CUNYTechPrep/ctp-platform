import { Lock } from "lucide-react";
import Link from "next/link";

import { SampleBadge, WHY_NOT } from "@/components/ctp/dashboard-card";
import { StackedDays } from "@/components/ctp/stacked-days";
import { Badge } from "@/components/ui/badge";
import type { FlagOverview, FlagSeen } from "@/lib/experiments/flag-overview";
import { splitInWords } from "@/lib/experiments/flag-tests";
import { rolloutInWords } from "@/lib/experiments/flag-rollout";
import { count } from "@/lib/platform/feature";
import type { FlagAccess } from "@/lib/platform/flag-access";

import { FlagControls, FlagState, OnOrOff } from "./flag-controls";

const WHEN = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
const PARTS = [{ id: "on", name: "On" }, { id: "off", name: "Off" }];
const MOVES = 5;

function Flag({ flag, people, counts, allDays, mayChange }: { flag: FlagSeen; mayChange: boolean } & Omit<FlagOverview, "flags">) {
  const { key, description, locked, waits, version, test, rollout, reaches, updatedAt, uses, moves } = flag;
  const change = ({ from, to }: FlagSeen["moves"][number]) => `${rolloutInWords(from)} → ${rolloutInWords(to)}`;
  // Cloudflare's days are in UTC, and so are these.
  const days = allDays.map((day) => {
    const that = moves.filter(({ at }) => at.toISOString().startsWith(day)).reverse();
    const total = (on: boolean) => uses.filter((use) => use.day === day && use.on === on).reduce((all, use) => all + use.count, 0);
    return { day, values: { on: total(true), off: total(false) }, mark: that.length > 0 ? that.map(change).join(", ") : undefined };
  });
  const checks = uses.reduce((all, use) => all + use.count, 0);
  return (
    <FlagState enabled={rollout.enabled} updatedAt={updatedAt}>
      <article aria-labelledby={`flag-${key}`} className="grid min-w-0 content-start gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={`flag-${key}`} className="font-mono font-semibold wrap-anywhere">{key}</h2>
              <OnOrOff />
              {locked && <Badge variant="outline"><Lock aria-hidden="true" />Locked</Badge>}
              {counts === "sample" && <SampleBadge />}
            </div>
            <p className="text-muted-foreground">{description}</p>
            {locked && !mayChange && <p className="mt-1 text-sm">Protected code uses this one, so only CTP&apos;s staff can change it.</p>}
            {waits && <p className="mt-1 text-sm">It was on before it was locked, so it&apos;s off for everyone until {mayChange ? "you" : "staff"} {test ? "stop its test and " : ""}turn it on again.</p>}
          </div>
          {mayChange && <FlagControls flag={{ key, rollout, updatedAt, test }} />}
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          {[
            ["Who gets it", rollout.enabled ? rolloutInWords(rollout) : "Nobody"],
            ...(test ? [["A/B test", `${splitInWords(test.versions)}, until ${DAY.format(test.endsAt)}`]] : version ? [["Version", version]] : []),
            ["Reaches now", `${count(reaches)} of ${count(people)} people`],
            ["Last changed", updatedAt ? WHEN.format(updatedAt) : "Not yet"],
            ...(counts === "ok" || counts === "sample" ? [["Checked", `${count(checks)} times`]] : []),
          ].map(([name, value]) => (
            <div key={name}>
              <dt className="text-sm text-muted-foreground">{name}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        {test && <p className="text-sm"><Link href="/platform/experiments" className="underline underline-offset-4">See what comes of the test</Link></p>}
        {counts === "off" || counts === "unavailable" ? <p className="text-muted-foreground">{WHY_NOT[counts]}</p> : checks === 0 ? <p className="text-muted-foreground">Nothing checked it in these days.</p> : (
          <section aria-labelledby={`flag-${key} checks-${key}`} className="grid min-w-0 gap-2">
            <div>
              <h3 id={`checks-${key}`} className="text-sm font-medium">Checks each day</h3>
              <p className="text-sm text-muted-foreground">Each time the site checked this flag, and whether the feature was on for that person.</p>
            </div>
            <StackedDays parts={PARTS} days={days} markName="Rollout changed" />
          </section>
        )}
        {moves.length > 0 && (
          <div>
            <h3 className="text-sm font-medium">Changes</h3>
            <ul className="mt-1 grid gap-1 text-sm">
              {moves.slice(0, MOVES).map((move) => (
                <li key={move.at.toISOString()}>
                  <span className="text-muted-foreground">{WHEN.format(move.at)}:</span> {change(move)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </article>
    </FlagState>
  );
}

const WHO: Record<FlagAccess, string> = {
  all: "A change works right away, on this site only. It goes in the audit log.",
  unlocked: "You can change every flag that isn't locked. A change works right away for everyone it's for, on this site only. Know what a flag does before you do. It goes in the audit log.",
  none: "Fellows and CTP's staff can change these.",
};

/** Every flag, and the ways to change them for whoever may. */
export function FlagsView({ overview: { flags, ...rest }, access }: { overview: FlagOverview; access: FlagAccess }) {
  return (
    <>
      <p className="max-w-prose text-muted-foreground">
        {WHO[access]}
        {access !== "none" && " A new flag comes in with the PR that uses it."}
      </p>
      {flags.length === 0 ? <p className="text-muted-foreground">There are no flags yet.</p> : flags.map((flag) => <Flag key={flag.key} flag={flag} mayChange={access === "all" || (access === "unlocked" && !flag.locked)} {...rest} />)}
    </>
  );
}
