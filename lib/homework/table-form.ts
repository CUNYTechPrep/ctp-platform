// What someone typed about a table, in the form under a drawing. Anything that
// can't be kept is said, and nothing is left out without a word.

export const MAX_COLUMNS = 40;
export const MAX_NAME_CHARS = 80;

const named = (name: string) => (name.length > 40 ? `“${name.slice(0, 40)}…”` : `“${name}”`);

/** Blank lines are fine. `keys` are written the way the columns are. */
export function readTableForm(columnsText: string, keysText: string): { ok: true; columns: string[]; keys: string[] } | { ok: false; message: string } {
  const refuse = (message: string) => ({ ok: false as const, message });
  const columns = columnsText.split("\n").map((line) => line.trim()).filter(Boolean);
  const long = columns.find((column) => column.length > MAX_NAME_CHARS);
  if (long) return refuse(`${named(long)} is ${long.length} characters. A column can have ${MAX_NAME_CHARS}.`);
  const twice = columns.find((column, index) => columns.indexOf(column) !== index);
  if (twice) return refuse(`${named(twice)} is there twice. Take one out, or give it another name.`);
  if (columns.length > MAX_COLUMNS) return refuse(`That's ${columns.length} columns. A table can have ${MAX_COLUMNS}.`);

  const wanted = keysText.split(",").map((key) => key.trim()).filter(Boolean);
  const isKey = (column: string) => wanted.some((key) => key.toLowerCase() === column.toLowerCase());
  const missing = wanted.find((key) => !columns.some((column) => column.toLowerCase() === key.toLowerCase()));
  if (missing) return refuse(`${named(missing)} is in the primary key, but it isn't one of the columns.`);
  return { ok: true, columns, keys: columns.filter(isKey) };
}
