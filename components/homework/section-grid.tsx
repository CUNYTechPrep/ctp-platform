import { ChevronRight, Flag } from "lucide-react";

import { AppLink } from "@/components/ctp/app-link";
import { PROGRESS, ProgressBadge } from "@/components/homework/progress-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { nothingAccepted } from "@/lib/badges/check-in";
import type { FeedbackStanding } from "@/lib/badges/evidence";
import { scoreInWords } from "@/lib/homework/questions";
import type { GridCell, GridColumn, SectionGrid as Grid } from "@/lib/homework/review";
import { shortClassTime } from "@/lib/homework/weeks";
import { cn } from "@/lib/utils";

/** Each week with its columns, in order. Everything in a week is due at the same class. */
function byWeek(columns: GridColumn[]) {
  const weeks: { week: number; due: Date | null; columns: GridColumn[] }[] = [];
  for (const column of columns) {
    if (weeks.at(-1)?.week !== column.week) weeks.push({ week: column.week, due: null, columns: [] });
    const week = weeks.at(-1)!;
    // A quiz is over when it's closed, and project votes have a date of their own.
    if (!column.quiz && !column.ownDate) week.due ??= column.due;
    week.columns.push(column);
  }
  return weeks;
}

const feedbackInWords = (standing: FeedbackStanding) => (standing.is === "none" ? "No feedback yet" : standing.is === "changed" ? "Changed, look again" : `${standing.accepted} of ${standing.of} accepted`);

/** Beside the names while the weeks are scrolled past. On a phone there's only room for the names. */
const DONE = "min-w-28 bg-background md:sticky md:left-44 md:z-10";
/** For an Interview Prep Task: who has to do it, and who chose to. */
const whose = ({ interviewPrep }: GridColumn, { progress, optional }: GridCell) => (!interviewPrep || progress === null ? null : !optional ? "Required" : progress === "turned-in" ? "Chose to do it" : "Optional");

/** Who turned in what: one row per fellow, one column per item, under its week. An item's name opens the item, and a cell with work in it opens the work, wherever it's clicked. */
export function SectionGrid({ grid, pages }: { grid: Grid; /** Where the page of each fellow is, by member. Only the ones that the reader can open. */ pages?: ReadonlyMap<string, string> }) {
  const { columns, rows } = grid;
  /** A line down the table where a week starts. */
  const weekLine = (index: number) => columns[index]!.week !== columns[index - 1]?.week && "border-l border-border";
  return (
    <div className="relative overflow-x-auto rounded-lg border border-border" role="region" aria-label={`Homework of the ${grid.section.name} section`} tabIndex={0}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col" rowSpan={2} className="sticky left-0 z-10 w-40 min-w-40 bg-background py-2 align-bottom md:w-44 md:min-w-44">
              Fellow
            </TableHead>
            <TableHead scope="col" rowSpan={2} className={cn(DONE, "py-2 align-bottom")}>
              Done<span className="sr-only">, turned in or excused</span>
            </TableHead>
            {byWeek(columns).map(({ week, due, columns: items }) => (
              <TableHead key={week} scope="colgroup" colSpan={items.length} className="border-l border-border py-2">
                {/* Stays in view beside the names while its week is scrolled past. */}
                <span className="sticky left-42 inline-block md:left-74">
                  <span className="block font-semibold text-foreground">Week {week}</span>
                  {due && <span className="block text-xs font-normal">Due {shortClassTime(due)}</span>}
                </span>
              </TableHead>
            ))}
          </TableRow>
          <TableRow>
            {columns.map((column, index) => (
              <TableHead key={column.itemId} scope="col" className={cn("min-w-44 py-2 align-bottom", weekLine(index))}>
                <AppLink href={`/homework/week/${column.week}/${encodeURIComponent(column.slug)}?section=${encodeURIComponent(grid.section.slug)}`} className="block w-fit text-primary underline underline-offset-4">
                  {column.title}
                </AppLink>
                {column.ownDate && column.due && <span className="block text-xs font-normal">Due {shortClassTime(column.due)}</span>}
                {column.interviewPrep && <span className="block text-xs font-normal">Optional, except on a team without a project</span>}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.memberId}>
              <th scope="row" className="sticky left-0 z-10 bg-background px-2 py-3 text-left align-middle font-medium">
                {pages?.has(row.memberId) ? <AppLink href={`/fellows/${pages.get(row.memberId)}`} className="text-link underline underline-offset-4">{row.name}</AppLink> : row.name}
                {/* Beside the name on a phone, where the next column doesn't stay. */}
                {row.pastDue > 0 && <span className="block font-medium text-destructive md:hidden">{row.pastDue} past due</span>}
                {row.left && <span className="block text-xs font-normal text-muted-foreground">Not in this section anymore</span>}
                {row.noOneTwice && <span className="block text-xs font-normal text-muted-foreground">No one helped, twice in a row</span>}
                {row.noneAccepted && <span className="block text-xs font-normal text-muted-foreground">{nothingAccepted(row.noneAccepted)}</span>}
                {!row.signedIn && <span className="block text-xs font-normal text-muted-foreground">Hasn&apos;t signed in yet</span>}
              </th>
              <TableCell className={cn(DONE, "tabular-nums")}>
                <span className="font-semibold">{`${row.settled} of ${row.open}`}</span>
                {row.pastDue > 0 && <span className="hidden font-medium text-destructive md:block">{row.pastDue} past due</span>}
              </TableCell>
              {row.cells.map((cell, index) => {
                const about = whose(columns[index]!, cell);
                return (
                <TableCell key={columns[index]!.itemId} className={cn("relative", weekLine(index), cell.submissionId && "hover:bg-accent")}>
                  {cell.progress === null ? (
                    <span className="text-muted-foreground">
                      <span aria-hidden="true">–</span>
                      <span className="sr-only">Nothing here from them</span>
                    </span>
                  ) : cell.optional && (cell.progress === "waiting" || cell.progress === "not-started") ? null : cell.progress === "waiting" ? (
                    <span className="text-sm text-muted-foreground">Opens after Part 1</span>
                  ) : cell.submissionId ? (
                    <AppLink href={`/homework/review/${cell.submissionId}`} className="flex items-center gap-1 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring" aria-label={`${row.name}, ${columns[index]!.title}: ${PROGRESS[cell.progress].label}${about ? `, ${about.toLowerCase()}` : ""}${cell.flagged ? ", flagged to share in class" : ""}`}>
                      <ProgressBadge quiet progress={cell.progress} />
                      {cell.flagged && <Flag className="size-4 text-primary" aria-hidden="true" />}
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                    </AppLink>
                  ) : (
                    <ProgressBadge quiet progress={cell.progress} />
                  )}
                  {about && <span className="mt-1 block text-xs text-muted-foreground">{about}</span>}
                  {cell.score && <span className="mt-1 block text-xs text-muted-foreground">{scoreInWords(cell.score)}</span>}
                  {cell.feedback && <span className="mt-1 block text-xs text-muted-foreground">{feedbackInWords(cell.feedback)}</span>}
                  {cell.noOneHelped && <span className="mt-1 block text-xs text-muted-foreground">No one helped</span>}
                </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
