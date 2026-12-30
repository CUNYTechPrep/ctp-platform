import { TriangleAlert } from "lucide-react";
import Link from "next/link";

import { ListTable, ListTableBody, ListTableCell, ListTableHead, ListTableHeader, ListTableRow, ListTableRowHead, opensRow } from "@/components/ctp/list-table";
import { ChangeDate } from "@/components/homework/change-date";
import type { Cell, Schedule } from "@/lib/homework/schedule";
import { shortClassTime } from "@/lib/homework/weeks";

type Times = Pick<Cell, "state" | "at" | "by">;

/**
 * What a cell says. A time someone picked says so, because it doesn't move with the class. `ofWeek` is its week in the
 * same section: a piece of homework gives a time only when it isn't the one of its week.
 */
export function whenInWords({ state, at, by }: Times, ofWeek: Times | null, now: Date): { text: string; note: string | null } {
  if (state === "held") return { text: "Held back", note: null };
  if (state === "none") return { text: "No date yet", note: null };
  if (state === "late") return { text: "Waits for you", note: null };
  const out = state === "out";
  // A date of its own stays when the week moves, so that one says so.
  if (ofWeek && at && (out || by !== "item") && ofWeek.at?.getTime() === at.getTime()) return { text: out ? "Out" : "With its week", note: null };
  const time = at && shortClassTime(at, now);
  const picked = by === "class" ? null : by === "week" && ofWeek ? null : "Not the start of class";
  return { text: !ofWeek ? time! : out ? `Out since ${time}` : `Goes out ${time}`, note: out ? null : picked };
}

/** On a phone the sections are under each other, each with its button beside it. */
const CELL = "align-top whitespace-normal max-sm:mt-2 max-sm:flex max-sm:items-start max-sm:justify-between max-sm:gap-3";
const BUTTON = "relative z-10 shrink-0 sm:mt-1 sm:block";
/** The section, where the name of its column can't be seen. */
const Section = ({ name }: { name: string }) => <span aria-hidden="true" className="block text-sm font-normal text-muted-foreground sm:hidden">{name}</span>;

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
  const nameOf = (sectionId: string) => sections.find(({ id }) => id === sectionId)!.name;
  return (
    <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label={`When homework goes out, ${title}`} tabIndex={0}>
      <ListTable>
        <ListTableHeader>
          <ListTableRow>
            <ListTableHead className="min-w-56">Homework</ListTableHead>
            {sections.map(({ id, name }) => <ListTableHead key={id} className="min-w-56">{name}</ListTableHead>)}
          </ListTableRow>
        </ListTableHeader>
        {weeks.map(({ week, cells, items }) => (
          <ListTableBody key={week} className="border-b border-border last:border-0">
            <ListTableRow className="bg-muted/50 hover:bg-muted/50">
              <ListTableRowHead place="block" className="p-3 align-top font-semibold">Week {week}</ListTableRowHead>
              {cells.map((cell) => {
                const { text, note } = whenInWords(cell, null, now);
                return (
                  <ListTableCell key={cell.sectionId} place="block" className={CELL}>
                    <div className="min-w-0">
                      <Section name={nameOf(cell.sectionId)} />
                      <span className="font-medium">{text}</span>
                      {note && !cell.fixed && <span className="block text-sm text-muted-foreground">{note}</span>}
                    </div>
                    {!cell.fixed && <span className={BUTTON}>{change(`Week ${week}`, { week }, cell, cells)}</span>}
                  </ListTableCell>
                );
              })}
            </ListTableRow>
            {items.map((item) => (
              <ListTableRow key={item.itemId}>
                <ListTableRowHead place="block" className="p-3 pl-6 align-top font-normal">
                  <Link href={`/admin/homework/${item.versionId}`} className={`text-link hover:underline hover:underline-offset-4 ${opensRow}`}>{item.title}</Link>
                  {item.warnings.map((warning) => (
                    <span key={warning} className="mt-1 flex items-start gap-1.5 text-sm">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      {warning}
                    </span>
                  ))}
                </ListTableRowHead>
                {item.cells.map((cell, index) => {
                  if (!cell) return <ListTableCell key={sections[index]!.id} place="block" className="align-top text-muted-foreground max-sm:mt-2"><Section name={sections[index]!.name} />Not for this section</ListTableCell>;
                  const { text, note } = item.quiz && cell.state !== "out" ? { text: "Opens when an instructor opens it", note: null } : whenInWords(cell, cells.find(({ sectionId }) => sectionId === cell.sectionId) ?? null, now);
                  return (
                    <ListTableCell key={cell.sectionId} place="block" className={CELL}>
                      <div className="min-w-0">
                        <Section name={nameOf(cell.sectionId)} />
                        {text}
                        {note && <span className="block text-sm text-muted-foreground">{note}</span>}
                      </div>
                      {!cell.fixed && <span className={BUTTON}>{change(item.title, { itemId: item.itemId }, cell, item.cells)}</span>}
                    </ListTableCell>
                  );
                })}
              </ListTableRow>
            ))}
          </ListTableBody>
        ))}
      </ListTable>
    </div>
  );
}
