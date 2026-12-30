import { Check, Circle, CircleSlash, Clock, VideoOff, X } from "lucide-react";

import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { classesSoFar, type Outcome, type WeekClass } from "@/lib/attendance/marks";
import { cellInWords, pauseNote, soFar, type Cell, type CellState, type WeekCount } from "@/lib/badges/weeks";
import { shortClassTime } from "@/lib/homework/weeks";
import { cn } from "@/lib/utils";

const LOOK: Record<CellState, { icon: typeof Check; className: string; said: string }> = {
  "on-time": { icon: Check, className: "bg-primary text-primary-foreground", said: "On time" },
  late: { icon: Clock, className: "bg-warning text-warning-foreground", said: "Late" },
  missing: { icon: X, className: "bg-destructive text-destructive-foreground", said: "Missing" },
  excused: { icon: CircleSlash, className: "bg-secondary text-secondary-foreground", said: "" },
  open: { icon: Circle, className: "text-muted-foreground", said: "Not due yet" },
};

function Mark({ cell, words }: { cell: Cell | null; words: (cell: Cell) => string }) {
  if (!cell) return <span className="text-muted-foreground">None</span>;
  const { icon: Icon, className, said } = LOOK[cell.state];
  return (
    <span className="grid justify-items-center gap-1">
      <span className={cn("grid size-7 place-content-center rounded-full", className)}>
        <Icon className={cell.state === "open" ? "size-7" : "size-4"} aria-hidden="true" />
      </span>
      <span className="whitespace-nowrap">
        {said && <span className="sr-only">{said}, </span>}
        {words(cell)}
      </span>
    </span>
  );
}

const CLASS_LOOK: Record<Outcome, { icon: typeof Check; className: string; text: string }> = {
  here: { icon: Check, className: "bg-primary text-primary-foreground", text: "Here" },
  late: { icon: Clock, className: "bg-primary text-primary-foreground", text: "Came late" },
  excused: { icon: CircleSlash, className: "bg-secondary text-secondary-foreground", text: "Excused" },
  unexcused: { icon: X, className: "bg-destructive text-destructive-foreground", text: "Unexcused" },
  "camera-excused": { icon: CircleSlash, className: "bg-secondary text-secondary-foreground", text: "Camera excused" },
  "camera-unexcused": { icon: VideoOff, className: "bg-destructive text-destructive-foreground", text: "Camera off" },
};

function ClassMark({ one }: { one: WeekClass | undefined }) {
  if (!one?.outcome) return <span className="text-muted-foreground">{one?.over ? "Not marked" : "Coming up"}</span>;
  const { icon: Icon, className, text } = CLASS_LOOK[one.outcome];
  return (
    <span className="grid justify-items-center gap-1">
      <span className={cn("grid size-7 place-content-center rounded-full", className)}>
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="whitespace-nowrap">{text}</span>
      {one.cameraShare != null && <span className="text-xs whitespace-nowrap text-muted-foreground">Camera {one.cameraShare}%</span>}
    </span>
  );
}

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long" });

function What({ name, about }: { name: string; about: string }) {
  return (
    <TableHead scope="row" className="sticky left-0 h-auto min-w-36 bg-card py-3 text-left">
      <span className="block font-semibold text-foreground">{name}</span>
      <span className="block text-sm font-normal text-muted-foreground">{about}</span>
    </TableHead>
  );
}

/** A semester at a glance: a column for each week, and what it adds up to. It only has counts. */
export function WeekTable({ weeks: counted, classes = [], own = false }: { weeks: WeekCount[]; /** It's the reader's own. */ own?: boolean; /** Without any, attendance isn't in it. */ classes?: WeekClass[] }) {
  // A class counts in a week without homework too.
  const without = classes.filter(({ week, outcome }) => outcome !== null && !counted.some((one) => one.week === week)).map(({ week }): WeekCount => ({ week, due: null, current: false, homework: null, entry: null, kudos: 0 }));
  const weeks = [...counted, ...without].sort((a, b) => a.week - b.week);
  if (weeks.length === 0) return <p className="text-muted-foreground">No homework is out yet this semester.</p>;
  const kudos = weeks.reduce((sum, week) => sum + week.kudos, 0);
  const note = pauseNote(counted);
  return (
    <div className="grid min-w-0 gap-4">
      <div role="region" aria-label="Table of weeks" tabIndex={0} className="min-w-0 overflow-x-auto">
        <table className="w-full text-sm">
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className="sticky left-0 bg-card">
                What
              </TableHead>
              {weeks.map(({ week, due, current }) => (
                <TableHead key={week} scope="col" title={due ? `Due ${shortClassTime(due)}` : undefined} className={cn("text-center whitespace-nowrap", current && "text-foreground")}>
                  Week {week}
                  {current && <span className="sr-only">, now</span>}
                </TableHead>
              ))}
              <TableHead scope="col" className="whitespace-nowrap">
                So far
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <What name="Homework" about="On time, late or excused" />
              {weeks.map(({ week, homework }) => (
                <TableCell key={week} className="text-center">
                  <Mark cell={homework} words={cellInWords} />
                </TableCell>
              ))}
              <TableCell className="whitespace-nowrap">{soFar(weeks, "homework")}</TableCell>
            </TableRow>
            <TableRow>
              <What name="Self-advocacy" about="The weekly entry" />
              {weeks.map(({ week, entry, due }) => (
                <TableCell key={week} className="text-center">
                  <Mark cell={entry} words={({ state }) => (state === "on-time" ? "In" : state === "late" ? "In late" : state === "missing" ? "Missing" : state === "excused" ? "Excused" : due ? DAY.format(due) : "To do")} />
                </TableCell>
              ))}
              <TableCell className="whitespace-nowrap">{soFar(weeks, "entry")}</TableCell>
            </TableRow>
            {classes.length > 0 && (
              <TableRow>
                <What name="Class" about="Once the class is confirmed" />
                {weeks.map(({ week }) => (
                  <TableCell key={week} className="text-center">
                    <ClassMark one={classes.find((one) => one.week === week)} />
                  </TableCell>
                ))}
                <TableCell className="whitespace-nowrap">{classesSoFar(classes)}</TableCell>
              </TableRow>
            )}
            <TableRow>
              <What name="Kudos" about="For helping other fellows" />
              {weeks.map((week) => (
                <TableCell key={week.week} className={cn("text-center text-lg", week.kudos > 0 ? "font-semibold" : "text-muted-foreground")}>
                  {week.kudos}
                </TableCell>
              ))}
              <TableCell className="whitespace-nowrap">{kudos} received</TableCell>
            </TableRow>
          </TableBody>
        </table>
      </div>
      {note && <p>{note}</p>}
      <p className="text-sm text-muted-foreground">Pull requests, reviews and issues don&apos;t count here. {own ? "Link the ones that matter in your entry." : "Fellows link the ones that matter in their entry."}</p>
    </div>
  );
}
