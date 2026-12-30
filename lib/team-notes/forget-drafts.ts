// Forgets the notes about teams that this browser keeps until they're saved (drafts.ts). In a file of its own, because the menu on every page
// needs it when someone signs out.

export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export const DRAFTS = "ctp-team-note:";
export const draftKeys = (store: Store): string[] => Array.from({ length: store.length }, (_, at) => store.key(at)).filter((key) => key !== null).filter((key) => key.startsWith(DRAFTS));

/** For signing out, on a computer that others may use. A browser can refuse to look. */
export function forgetDrafts(store: () => Store = () => localStorage) {
  try {
    draftKeys(store()).forEach((key) => store().removeItem(key));
  } catch {
    // Then there are none.
  }
}

/** Whether signing out would lose a note that someone typed and didn't save. */
export function hasDrafts(store: () => Store = () => localStorage): boolean {
  try {
    return draftKeys(store()).length > 0;
  } catch {
    return false;
  }
}
