import { TriangleAlert } from "lucide-react";
import Link from "next/link";

import { ChangeDate } from "@/components/homework/change-date";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Cell, Schedule } from "@/lib/homework/schedule";
import { formatClassTime } from "@/lib/homework/weeks";

/** What a cell says. A time someone picked says so, because it doesn't move with the class. */
export function whenInWords({ state, at, by }: Pick<Cell, "state" | "at" | "by">, aboutWeek: boolean): { text: string; note: string | null } {
  const time = at && formatClassTime(at);
  if (state === "held") return { text: "Held back", note: null };
  if (state === "none") return { text: "No date yet", note: null };
  if (state === "late") return { text: "Waits for you", note: null };
  const picked = by === "class" ? null : by === "week" && !aboutWeek ? null : "Not the start of class";
  return { text: state === "out" ? (aboutWeek ? time! : `Out since ${time}`) : aboutWeek ? time! : `Goes out ${time}`, note: state === "out" ? null : picked };
}

/** Weeks down, sections across: when each piece of homework goes out. For one track in one semester. */
export function ScheduleTable({ schedule: { sections, weeks, title }, now }: { schedule: Pick<Schedule, "sections" | "weeks" | "title">; now: Date }) {
  const change = (what: string, target: { week: number } | { itemId: string }, cell: Cell, all: (Cell | null)[]) => {
    const section = sections.find(({ id }) => id === cell.sectionId)!;
    const others = sections.filter(({ id }) => id !== section.id && all.some((other) => other?.sectionId === id && !other.fixed));
    return (
      <ChangeDate
        what={what}
        target={target}
        section={section}
        others={others}
        usual={cell.usual?.text ?? null}
        usualPassed={cell.usual !== null && new Date(cell.usual.at) <= now}
        now={cell.state === "held" && cell.by === ("week" in target ? "week" : "item") ? "hold" : cell.by === ("week" in target ? "week" : "item") || (cell.usual !== null && new Date(cell.usual.at) <= now) ? "clock" : "usual"}
        clock={cell.state === "late" ? null : cell.clock}
      />
    );
  };
  return (
    <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label={`When homework goes out, ${title}`} tabIndex={0}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col" className="min-w-56">Homework</TableHead>
            {sections.map(({ id, name }) => <TableHead key={id} scope="col" className="min-w-56">{name}</TableHead>)}
          </TableRow>
        </TableHeader>
        {weeks.map(({ week, cells, items }) => (
          <TableBody key={week} className="border-b border-border last:border-0">
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <th scope="row" className="p-3 text-left align-top font-semibold">Week {week}</th>
              {cells.map((cell) => {
                const { text, note } = whenInWords(cell, true);
                return (
                  <TableCell key={cell.sectionId} className="align-top whitespace-normal">
                    <span className="font-medium">{text}</span>
                    {note && !cell.fixed && <span className="block text-sm text-muted-foreground">{note}</span>}
                    {!cell.fixed && <span className="mt-1 block">{change(`Week ${week}`, { week }, cell, cells)}</span>}
                  </TableCell>
                );
              })}
            </TableRow>
            {items.map((item) => (
              <TableRow key={item.itemId}>
                <th scope="row" className="p-3 pl-6 text-left align-top font-normal whitespace-normal">
                  <Link href={`/admin/homework/${item.versionId}`} className="text-link hover:underline hover:underline-offset-4">{item.title}</Link>
                  {item.warnings.map((warning) => (
                    <span key={warning} className="mt-1 flex items-start gap-1.5 text-sm">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      {warning}
                    </span>
                  ))}
                </th>
                {item.cells.map((cell, index) => {
                  if (!cell) return <TableCell key={sections[index]!.id} className="align-top text-muted-foreground">Not for this section</TableCell>;
                  const { text, note } = item.quiz && cell.state !== "out" ? { text: "Opens when an instructor opens it", note: null } : whenInWords(cell, false);
                  return (
                    <TableCell key={cell.sectionId} className="align-top whitespace-normal">
                      {text}
                      {note && <span className="block text-sm text-muted-foreground">{note}</span>}
                      {!cell.fixed && <span className="mt-1 block">{change(item.title, { itemId: item.itemId }, cell, item.cells)}</span>}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        ))}
      </Table>
    </div>
  );
}
