import { StopTest } from "@/app/platform/flags/test-controls";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Compared } from "@/lib/experiments/compare";
import type { ExperimentSeen } from "@/lib/experiments/results";
import type { FlagTest } from "@/lib/experiments/flag-tests";
import { count } from "@/lib/platform/feature";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });
const STATES = { draft: "Draft", running: "Running", over: "Over, pick a version", stopped: "Stopped" } as const;
const points = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value)}`;
const SAYS = { more: "More", less: "Less", unclear: "Can't tell yet" } as const;

const inWords = ({ says, difference, low, high }: Compared) => `${SAYS[says]}: ${points(difference)} points, likely ${points(low)} to ${points(high)}`;

/** An open test that they may stop, by the key of its experiment. */
export type Stoppable = Record<string, { flag: string; test: FlagTest }>;

function Experiment({ experiment: { key, flag, expects, metric, state, startedAt, endsAt, stoppedAt, picked, versions }, days, stoppable }: { experiment: ExperimentSeen; days: number; stoppable?: Stoppable[string] }) {
  const id = `experiment-${key}`;
  const dates = [startedAt && `Started ${DAY.format(startedAt)}`, stoppedAt ? `stopped ${DAY.format(stoppedAt)}` : endsAt && `ends ${DAY.format(endsAt)}`].filter(Boolean).join(", ");
  return (
    <article aria-labelledby={id} className="grid min-w-0 content-start gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={id} className="font-mono font-semibold wrap-anywhere">{flag ?? key}</h2>
            <Badge variant={state === "running" ? "default" : "outline"}>{STATES[state]}</Badge>
          </div>
          <p className="max-w-prose">{expects}</p>
          {dates && <p className="text-sm text-muted-foreground">{dates}{picked && `. Everyone gets ${picked}`}</p>}
        </div>
        {stoppable && <StopTest {...stoppable} />}
      </div>
      <p className="text-sm">
        <span className="text-muted-foreground">Judged by</span> <span className="font-mono wrap-anywhere">{metric.name}</span>. {metric.about}
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Version</TableHead>
            <TableHead>Share</TableHead>
            <TableHead>Met it</TableHead>
            <TableHead>Did it within {days} days</TableHead>
            <TableHead>Next to {versions[0]?.key}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {versions.map((version, at) => (
            <TableRow key={version.key}>
              <TableCell className="font-mono">{version.key}</TableCell>
              <TableCell>{version.planned === null ? "Held out" : `${version.planned}%`}</TableCell>
              <TableCell>{count(version.people)}</TableCell>
              <TableCell>{version.result ? `${Math.round((100 * version.result.did) / version.result.people)}% (${count(version.result.did)} of ${count(version.result.people)})` : "Too few people so far"}</TableCell>
              <TableCell>{at === 0 ? "" : version.compared ? inWords(version.compared) : "Can't tell yet"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </article>
  );
}

/** Each test, what's expected of it and what came of it so far. */
export function ExperimentsView({ experiments, days, stoppable }: { experiments: ExperimentSeen[]; days: number; stoppable: Stoppable }) {
  return (
    <>
      <div className="grid max-w-prose gap-2 text-muted-foreground">
        <p>To test a flag, press Start A/B test at the flag. A person counts {days} days after they first met it, and a version shows up once five people count.</p>
        <p>Early numbers jump around, so wait for the end before you pick a version. &quot;Can&apos;t tell yet&quot; means the difference could be chance.</p>
      </div>
      {experiments.length === 0 ? <p className="text-muted-foreground">There are no tests yet.</p> : experiments.map((experiment) => <Experiment key={experiment.key} experiment={experiment} days={days} stoppable={stoppable[experiment.key]} />)}
    </>
  );
}
