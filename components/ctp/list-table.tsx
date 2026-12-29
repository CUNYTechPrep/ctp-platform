import type { ComponentProps } from "react";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/*
 * A table that's a list of blocks on a phone, up to sm. It's one table with another look, and not a second copy.
 * Some browsers stop reading a table as one when its display changes, so every part has its role written out.
 */

/** For the link of a row. On a phone the whole block opens it. Other links and buttons in the row need `relative z-10`. */
export const opensRow = "max-sm:after:absolute max-sm:after:inset-0 max-sm:after:content-['']";

/** Where a cell goes on a phone. The order stays the one of the columns. */
const PLACES = {
  /** The first line: the name, and next to it how it stands. */
  first: "max-sm:mr-2 max-sm:inline-block max-sm:min-h-7 max-sm:max-w-full max-sm:content-center max-sm:align-middle",
  /** Starts a gray line. */
  line: "max-sm:inline max-sm:text-muted-foreground max-sm:before:block max-sm:before:content-['']",
  /** Goes on in the same gray line. */
  more: "max-sm:inline max-sm:text-muted-foreground max-sm:before:content-['_·_']",
  /** All of the width. */
  block: "max-sm:block",
  /** The checkbox, on the left. */
  pick: "max-sm:absolute max-sm:top-4 max-sm:left-4 max-sm:z-10",
  /** The button, on the right. */
  end: "max-sm:absolute max-sm:top-2 max-sm:right-3 max-sm:z-10",
} as const;
type Place = keyof typeof PLACES;

export function ListTable({ className, ...props }: ComponentProps<typeof Table>) {
  return <Table role="table" className={cn("max-sm:block", className)} {...props} />;
}

/** The names of the columns. On a phone only a screen reader gets them. */
export function ListTableHeader({ className, ...props }: ComponentProps<typeof TableHeader>) {
  return <TableHeader role="rowgroup" className={cn("max-sm:sr-only", className)} {...props} />;
}

export function ListTableBody({ className, ...props }: ComponentProps<typeof TableBody>) {
  return <TableBody role="rowgroup" className={cn("max-sm:block", className)} {...props} />;
}

// The empty box in the corner keeps the first line off the button. The lines under it use all of the width.
export function ListTableRow({ className, ...props }: ComponentProps<typeof TableRow>) {
  return <TableRow role="row" className={cn("max-sm:relative max-sm:block max-sm:min-h-14 max-sm:px-4 max-sm:py-3 max-sm:[overflow-wrap:anywhere] max-sm:has-[>[data-place=end]]:before:float-right max-sm:has-[>[data-place=end]]:before:h-7 max-sm:has-[>[data-place=end]]:before:w-24 max-sm:has-[>[data-place=pick]]:pl-11", className)} {...props} />;
}

export function ListTableHead(props: ComponentProps<typeof TableHead>) {
  return <TableHead role="columnheader" scope="col" {...props} />;
}

type CellProps = {
  place: Place;
  /** What the number is, where the name of its column can't be seen. */
  label?: string;
};
const Label = ({ children }: { children?: string }) => children && <span aria-hidden="true" className="sm:hidden">{children} </span>;

export function ListTableCell({ place, label, className, children, ...props }: ComponentProps<typeof TableCell> & CellProps) {
  return (
    <TableCell role="cell" data-place={place} className={cn("max-sm:p-0 max-sm:text-left max-sm:whitespace-normal", PLACES[place], className)} {...props}>
      <Label>{label}</Label>
      {children}
    </TableCell>
  );
}

/** The cell that names its row. */
export function ListTableRowHead({ place, label, className, children, ...props }: ComponentProps<typeof TableHead> & CellProps) {
  return (
    <TableHead role="rowheader" scope="row" data-place={place} className={cn("h-auto py-2 whitespace-normal text-foreground max-sm:p-0", PLACES[place], className)} {...props}>
      <Label>{label}</Label>
      {children}
    </TableHead>
  );
}
