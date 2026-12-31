// A Jupyter notebook that comes with a problem. Fellows download it and open it on their own computer, and the platform never runs it.
// It's kept next to the datasets (homework_data_files). Pure, so the import route and the command go by the same rules.

import { z } from "zod";

/** No dataset can have this name (problem-files.ts). */
export const NOTEBOOK = "notebook.ipynb";
/** What it's called once it's downloaded, by its problem. The import only takes a slug with small letters, digits and dashes. */
export const notebookName = (slug: string) => `${slug}.ipynb`;
/** Also one with another name, so whoever wrote it hears about it. One in staff/ is left out, like any file we don't know. */
export const isNotebookPath = (name: string) => /^[^/]+\.ipynb$/.test(name);

/** In bytes. */
const MAX_NOTEBOOK = 512 * 1024;

/** In the file a text is one string, or a list of them. */
const cellText = z.union([z.string(), z.array(z.string()).transform((lines) => lines.join(""))]);
/** What we count on. The rest is for Jupyter, and stays as it is. */
const notebookSchema = z.object({
  nbformat: z.literal(4),
  metadata: z.record(z.string(), z.unknown()).default({}),
  cells: z.array(z.object({ cell_type: z.enum(["code", "markdown", "raw"]), source: cellText, outputs: z.array(z.unknown()).default([]) })).min(1),
});

function parse(text: string) {
  // The database can't keep the first, and the second is what's left of bytes that aren't text.
  if (/[\0\uFFFD]/.test(text)) return null;
  try {
    return notebookSchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}

/** The text in its cells. Null when it can't be imported, and then `errors` says why. */
export function readNotebook(text: string, errors: string[]): string | null {
  if (new TextEncoder().encode(text).length > MAX_NOTEBOOK) {
    errors.push(`${NOTEBOOK} can be ${MAX_NOTEBOOK / 1024} KB at most. Link to bigger pictures and files in problem.md.`);
    return null;
  }
  const notebook = parse(text);
  if (!notebook) {
    errors.push(`${NOTEBOOK} isn't a notebook with something in it. Save it from Jupyter, in format 4.`);
    return null;
  }
  // What a cell printed is often the answer.
  if (notebook.cells.some(({ outputs }) => outputs.length > 0)) {
    errors.push(`${NOTEBOOK} still has what its cells printed. Clear all outputs in Jupyter, and save it again.`);
    return null;
  }
  // So is what a widget showed, and that stays behind when the outputs are cleared.
  if ("widgets" in notebook.metadata) {
    errors.push(`${NOTEBOOK} still has what its widgets showed. Clear the notebook's widget state in Jupyter, and save it again.`);
    return null;
  }
  return notebook.cells.map(({ source }) => source).join("\n");
}
