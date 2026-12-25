import Link from "next/link";

import { PROGRESS, ProgressBadge } from "@/components/homework/progress-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SectionGrid as Grid } from "@/lib/homework/review";
import { formatClassTime } from "@/lib/homework/weeks";

/** Who turned in what: one row per fellow, one column per item. A cell with work in it opens it. */
export function SectionGrid({ grid }: { grid: Grid }) {
  const { columns, rows } = grid;
  return (
    <div className="relative overflow-x-auto rounded-lg border border-border" role="region" aria-label={`Homework of the ${grid.section.name} section`} tabIndex={0}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col" className="sticky left-0 z-10 min-w-40 bg-background">
              Fellow
            </TableHead>
            {columns.map((column) => (
              <TableHead key={column.itemId} scope="col" className="min-w-44 py-3 align-bottom">
                <span className="block text-xs font-normal">Week {column.week}</span>
                <span className="block text-foreground">{column.title}</span>
                {column.interviewPrep && <span className="block text-xs font-normal">Interview prep only</span>}
                {column.due && <span className="block text-xs font-normal">Due {formatClassTime(column.due)}</span>}
              </TableHead>
            ))}
            <TableHead scope="col" className="min-w-28">
              Turned in or excused
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.memberId}>
              <th scope="row" className="sticky left-0 z-10 bg-background px-2 py-3 text-left align-middle font-medium">
                {row.name}
                {row.left && <span className="block text-xs font-normal text-muted-foreground">Not in this section anymore</span>}
                {!row.signedIn && <span className="block text-xs font-normal text-muted-foreground">Hasn&apos;t signed in yet</span>}
              </th>
              {row.cells.map((cell, index) => (
                <TableCell key={columns[index]!.itemId}>
                  {cell.progress === null ? (
                    <span className="text-muted-foreground">
                      <span aria-hidden="true">–</span>
                      <span className="sr-only">{row.left ? "Nothing here from them" : "Not on interview prep"}</span>
                    </span>
                  ) : cell.progress === "waiting" ? (
                    <span className="text-sm text-muted-foreground">Opens after Part 1</span>
                  ) : cell.submissionId ? (
                    <Link href={`/homework/review/${cell.submissionId}`} className="inline-block rounded-md hover:underline hover:underline-offset-4" aria-label={`${row.name}, ${columns[index]!.title}: ${PROGRESS[cell.progress].label}`}>
                      <ProgressBadge progress={cell.progress} />
                    </Link>
                  ) : (
                    <ProgressBadge progress={cell.progress} />
                  )}
                  {cell.noOneHelped && <span className="mt-1 block text-xs text-muted-foreground">No one helped</span>}
                </TableCell>
              ))}
              <TableCell className="tabular-nums">
                <span>{`${row.settled} of ${row.open}`}</span>
                {row.pastDue > 0 && <span className="block font-medium text-destructive">{row.pastDue} past due</span>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
