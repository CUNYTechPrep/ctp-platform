// Finds the email addresses in a CSV file, such as one saved from Google Sheets.
// Runs in the browser, so staff see what was found before anyone is invited.
// Pure, unit tested.

import { IMPORT_MAX, isSignInEmail, normalizeEmailInput } from "./schema";

export const CSV_MAX_BYTES = 1_000_000;

export type CsvEmails = {
  /** The heading of the column the addresses came from. Null when the file has no headings. */
  column: string | null;
  /** Lowercase, each address once, in the file's order. */
  emails: string[];
  /** How many times an address came up again. */
  repeated: number;
  /** Lines that were left out, with what stood where the address should be. */
  invalid: { line: number; value: string }[];
};

type Row = { line: number; cells: string[] };

/** Rows of a comma-separated file. A quoted cell can hold commas, line breaks and doubled quotes. Blank rows are dropped. */
export function readCsvRows(text: string): Row[] {
  const rows: Row[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let startedAt = 1;

  function endRow() {
    cells.push(cell.trim());
    if (cells.some((value) => value !== "")) rows.push({ line: startedAt, cells });
    cells = [];
    cell = "";
  }

  const source = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]!;
    if (char === "\n") line += 1;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (char === ",") {
      cells.push(cell.trim());
      cell = "";
    } else if (char === "\n") {
      endRow();
      startedAt = line;
    } else cell += char;
  }
  endRow();
  return rows;
}

/** A column called "Email" or "Email address" wins over one that only mentions email, such as "Parent email". */
function emailHeading(cells: string[]): number {
  const exact = cells.findIndex((cell) => /^e-?mail(\s+address)?$/i.test(cell));
  return exact >= 0 ? exact : cells.findIndex((cell) => /e-?mail/i.test(cell) && !cell.includes("@"));
}

export function readCsvEmails(text: string): CsvEmails | { error: string } {
  const rows = readCsvRows(text);
  const first = rows[0];
  if (!first) return { error: "This file is empty." };

  const heading = emailHeading(first.cells);
  const index = heading >= 0 ? heading : (rows.map(({ cells }) => cells.findIndex((cell) => isSignInEmail(cell))).find((at) => at >= 0) ?? -1);
  if (index < 0) return { error: "We could not find the email addresses. Put the heading “Email” above their column, then choose the file again." };

  const emails = new Set<string>();
  const invalid: CsvEmails["invalid"] = [];
  let repeated = 0;
  for (const { line, cells } of heading >= 0 ? rows.slice(1) : rows) {
    const value = cells[index] ?? "";
    const email = normalizeEmailInput(value);
    if (!email || !isSignInEmail(email)) invalid.push({ line, value });
    else if (emails.has(email)) repeated += 1;
    else emails.add(email);
  }
  if (emails.size > IMPORT_MAX) return { error: `This file has ${emails.size} addresses. Invite at most ${IMPORT_MAX} at a time.` };
  return { column: heading >= 0 ? first.cells[heading]! : null, emails: [...emails], repeated, invalid };
}
