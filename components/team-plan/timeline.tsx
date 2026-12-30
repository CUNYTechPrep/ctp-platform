import { AlertTriangle, Check } from "lucide-react";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { clashOf, placed, waitLines } from "@/lib/team-plan/clashes";
import { barsOf, spanOf, STATE_WORDS, teamWords, type Bar, type FeatureState, type Span, type Timeline as Data, type TimelineFeature, type TimelineTeam } from "@/lib/team-plan/timeline";
import { cn } from "@/lib/utils";

import { Lines, Outside } from "./lines";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
/** In pixels, because the arrows are drawn over all teams at once. */
const [HEAD, LANE, HEIGHT, GAP] = [28, 34, 28, 14];

const LOOKS: Record<FeatureState, string> = {
  done: "border-primary bg-primary text-primary-foreground",
  open: "border-chart-1 bg-card text-foreground",
  late: "border-destructive bg-card text-foreground",
};
const Icon = ({ state }: { state: FeatureState }) => (state === "done" ? <Check className="size-3.5 shrink-0" /> : state === "late" ? <AlertTriangle className="size-3.5 shrink-0 text-destructive" /> : null);

type Placed = Bar<TimelineFeature & { clash: boolean; tight: boolean }> & { top: number };
/** From the feature that's waited for, near its end, to the edge of the one that waits. `at` keeps arrows from lying on each other. */
function arrowOf(by: Placed, blocked: Placed, at: number) {
  const down = blocked.top > by.top;
  // Only the end of a tight one is drawn as a box.
  const box = ({ tight, left, width }: Placed) => (tight && width > 3 ? { left: left + width - 3, width: 3 } : { left, width });
  const inside = (one: Placed, x: number) => {
    const { left, width } = box(one);
    return Math.max(left + Math.min(1, width / 2), Math.min(x, left + width - Math.min(1, width / 2)));
  };
  const end = by.left + by.width - 1 - (at % 4) * 1.4;
  // Next to each other in one row, so it goes along under both.
  if (blocked.top === by.top) return { x1: inside(by, blocked.left > by.left ? end : by.left + 1), y1: by.top + HEIGHT, x2: inside(blocked, blocked.left > by.left ? blocked.left + 1 : blocked.left + blocked.width - 1), y2: blocked.top + HEIGHT, down: true, under: true };
  const x2 = inside(blocked, end);
  return { x1: inside(by, x2), y1: down ? by.top + HEIGHT : by.top, x2, y2: down ? blocked.top : blocked.top + HEIGHT, down, under: false };
}

/** Every team's features on one timeline, with an arrow where one waits for another. The sentences below it say the same, so this is only to look at. */
function Chart({ data: { sprints, now, teams, waits }, span }: { data: Data; span: Span }) {
  const shown = spanOf(sprints, span, now);
  if (!shown) return null;
  let top = 0;
  const rows = teams.map((team) => {
    const bars = barsOf(placed(team.features, waits), shown);
    const start = top;
    const lanes = Math.max(1, ...bars.map(({ lane }) => lane + 1));
    top += HEAD + lanes * LANE + GAP;
    return { team, start, lanes, bars: bars.map((bar): Placed => ({ ...bar, top: start + HEAD + bar.lane * LANE })) };
  });
  const all = rows.flatMap(({ bars }) => bars);
  const arrows = waits.flatMap((wait, at) => {
    const { blocked, by } = wait;
    const [from, to] = [by.is === "feature" ? all.find(({ id }) => id === by.id) : undefined, all.find(({ id }) => id === blocked.id)];
    return from && to ? [{ key: `${from.id}-${to.id}`, clash: clashOf(wait) !== null, ...arrowOf(from, to, at) }] : [];
  });
  const across = (at: Date) => ((at.getTime() - shown.from.getTime()) / (shown.until.getTime() - shown.from.getTime())) * 100;
  const today = across(now);
  return (
    <div aria-hidden="true" className="grid gap-3">
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <div className={cn("p-4", span === "all" ? "min-w-[64rem]" : "min-w-[36rem]")}>
          <div className="relative h-10 text-xs text-muted-foreground">
            {shown.sprints.map(({ sprint, from, until }) => (
              <div key={sprint} className="absolute inset-y-0 border-l border-border pl-2" style={{ left: `${across(from)}%`, width: `${across(until) - across(from)}%` }}>
                <p className="font-medium text-foreground">Sprint {sprint}</p>
                <p>{DAY.format(from)} to {DAY.format(until)}</p>
              </div>
            ))}
          </div>
          <div className="relative" style={{ height: top }}>
            {shown.sprints.map(({ sprint, from }) => <span key={sprint} className="absolute inset-y-0 border-l border-border" style={{ left: `${across(from)}%` }} />)}
            {today >= 0 && today <= 100 && (
              <span className="absolute inset-y-0 border-l-2 border-dashed border-foreground/60" style={{ left: `${today}%` }} />
            )}
            {/* Behind the features, so no line crosses a title. */}
            <svg viewBox={`0 0 100 ${top}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full" fill="none">
              {arrows.map(({ key, clash, x1, y1, x2, y2, down }) => <path key={key} d={`M${x1} ${y1} V${y1 + (down ? 3 : -3)} H${x2} V${y2}`} className={clash ? "stroke-chart-2" : "stroke-foreground"} strokeWidth={clash ? "2.5" : "1.75"} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
            </svg>
            {rows.map(({ team, start, lanes, bars }) => (
              <div key={team.id}>
                <p className="absolute left-0 z-10 max-w-full truncate bg-card pr-2 text-sm leading-7 font-semibold" style={{ top: start }}>{team.name}</p>
                {bars.length === 0 && <p className="absolute left-0 z-10 bg-card pr-2 text-sm text-muted-foreground" style={{ top: start + HEAD }}>{team.is === "shown" ? "Nothing planned in this time" : teamWords(team)}</p>}
                {bars.map((bar) => {
                  const icon = bar.clash && bar.state !== "late" ? <AlertTriangle className="size-3.5 shrink-0 text-chart-2" /> : <Icon state={bar.state} />;
                  const says = `${bar.title}: ${STATE_WORDS[bar.state].toLowerCase()}, due ${DAY.format(bar.due)}${bar.clash ? ". What it waits for isn't done in time" : ""}`;
                  const place = { left: `calc(${bar.left}% + 1px)`, width: `calc(${bar.width}% - 2px)`, top: bar.top, height: HEIGHT };
                  // No room is left before its own date, so there's only the end of it, with the title next to that.
                  return bar.tight ? (
                    <div key={bar.id} title={says} className="absolute flex items-center justify-end gap-1.5 text-xs font-medium" style={place}>
                      <span className="truncate bg-card px-1">{bar.title}</span>
                      <span className={cn("flex h-full w-7 shrink-0 items-center justify-center rounded-sm border-2", LOOKS[bar.state], bar.state !== "late" && "border-dashed border-chart-2")}>{icon}</span>
                    </div>
                  ) : (
                    <div key={bar.id} title={says} className={cn("absolute flex items-center gap-1 rounded-sm border-2 px-1.5 text-xs font-medium", LOOKS[bar.state])} style={place}>
                      {icon}
                      <span className="truncate">{bar.title}</span>
                    </div>
                  );
                })}
                <span className="absolute inset-x-0 border-b border-border" style={{ top: start + HEAD + lanes * LANE + GAP / 2 - 1 }} />
              </div>
            ))}
            {arrows.map(({ key, clash, x1, y1 }) => <span key={key} className={cn("pointer-events-none absolute z-20 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full", clash ? "bg-chart-2" : "bg-foreground")} style={{ left: `${x1}%`, top: y1 }} />)}
            {arrows.map(({ key, clash, x2, y2, down: goesDown, under }) => { const down = goesDown && !under; return (
              <svg key={key} viewBox="0 0 10 7" className={cn("pointer-events-none absolute z-20 h-[7px] w-[10px] -translate-x-1/2", clash ? "fill-chart-2" : "fill-foreground")} style={{ left: `${x2}%`, top: down ? y2 - 6 : y2 - 1 }}>
                <path d={down ? "M0 0 H10 L5 7 Z" : "M0 7 H10 L5 0 Z"} />
              </svg>
            ); })}
          </div>
        </div>
      </div>
      <p className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
        {(["done", "open", "late"] as const).map((state) => <span key={state} className="flex items-center gap-2"><span className={cn("inline-flex h-5 w-8 items-center justify-center rounded-sm border-2", LOOKS[state])}><Icon state={state} /></span> {STATE_WORDS[state]}</span>)}
        {today >= 0 && today <= 100 && <span className="flex items-center gap-2"><span className="h-5 border-l-2 border-dashed border-foreground/60" /> Today, {DAY.format(now)}</span>}
        {arrows.some(({ clash }) => clash) && <span className="flex items-center gap-2"><AlertTriangle className="size-4 shrink-0 text-chart-2" /> What it waits for isn&apos;t done in time</span>}
        {arrows.length > 0 && <span>An arrow goes from a dot on one feature to the feature that waits for it.</span>}
      </p>
    </div>
  );
}

function Features({ team }: { team: TimelineTeam }) {
  const features = [...team.features].sort((a, b) => a.due.getTime() - b.due.getTime() || a.number - b.number);
  return (
    <div className="grid min-w-0 gap-2">
      <h3 className="font-semibold break-words">{team.name}</h3>
      <p className="text-sm text-muted-foreground">{teamWords(team)}</p>
      {features.length > 0 && (
        <Table aria-label={`Features of ${team.name}`}>
          <TableHeader>
            <TableRow><TableHead scope="col">Feature</TableHead><TableHead scope="col">Due</TableHead><TableHead scope="col">Now</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {features.map(({ id, title, url, week, due, state }) => (
              <TableRow key={id}>
                <TableCell className="min-w-48 whitespace-normal break-words"><Outside href={url}>{title}</Outside></TableCell>
                <TableCell className="whitespace-nowrap">Week {week}, {DAY.format(due)}</TableCell>
                <TableCell><span className="flex items-center gap-1.5">{STATE_WORDS[state]}{state === "late" && <AlertTriangle aria-hidden="true" className="size-4 text-destructive" />}</span></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

/** The timeline of several teams: the chart, what waits for what in sentences, and every feature in a table that opens. */
export function Timeline({ data, span, id, of }: { data: Data; span: Span; /** Of its own when a page has more than one. */ id: string; /** The project's name, also only then. */ of?: string }) {
  const lines = waitLines(data.waits);
  return (
    <div className="grid min-w-0 gap-8">
      <Chart data={data} span={span} />
      <section aria-labelledby={`${id}-waits`} className="grid max-w-3xl gap-3">
        <h2 id={`${id}-waits`} className="font-heading text-xl font-semibold">What waits for what{of && ` in ${of}`}</h2>
        {lines.length === 0 ? (
          <p className="text-muted-foreground">No open feature waits for another one. If one does, open its issue on GitHub and pick <strong className="font-medium text-foreground">Mark as blocked by</strong> under Relationships.</p>
        ) : (
          <Lines of={lines} />
        )}
      </section>
      <details className="min-w-0">
        <summary className="w-fit cursor-pointer font-medium text-link underline underline-offset-4">Every team&apos;s features{of && ` in ${of}`}, in words</summary>
        <div className="mt-4 grid max-w-3xl min-w-0 gap-8">{data.teams.map((team) => <Features key={team.id} team={team} />)}</div>
      </details>
    </div>
  );
}
