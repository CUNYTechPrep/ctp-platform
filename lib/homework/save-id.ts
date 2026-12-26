// The name that goes with a save, from the page and on the row. No server code, so the page can use it.

/** A name for the tries since the last answer, and the number of this one. */
export const SAVE_ID = /^([\w-]{1,40})\.(\d{1,9})$/;

/** Whether the last save was an earlier try of this one, whose answer got lost. A later try means that this one was overtaken. */
export function isEarlierTry(last: string | null | undefined, now: string | undefined): boolean {
  const [before, after] = [SAVE_ID.exec(last ?? ""), SAVE_ID.exec(now ?? "")];
  return before !== null && after !== null && before[1] === after[1] && Number(before[2]) < Number(after[2]);
}
