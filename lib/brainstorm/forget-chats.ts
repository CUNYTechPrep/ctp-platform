// Forgets the Brainstorm chats that this browser keeps (kept-chat.ts). In a file of its own, because the menu on every page needs it when
// someone signs out.

export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export const CHATS = "ctp-brainstorm:";
export const chatKeys = (store: Store): string[] => Array.from({ length: store.length }, (_, at) => store.key(at)).filter((key) => key !== null).filter((key) => key.startsWith(CHATS));

/** Whether signing out would delete one. */
export function hasChats(store: () => Store = () => localStorage): boolean {
  try {
    return chatKeys(store()).length > 0;
  } catch {
    return false;
  }
}

/** For signing out, on a computer that others may use. A browser can refuse to look. */
export function forgetChats(store: () => Store = () => localStorage) {
  let keys: string[] = [];
  try {
    keys = chatKeys(store());
    keys.forEach((key) => store().removeItem(key));
  } catch {
    // Then there are none.
  }
  // The browser tells only the other tabs. A chat that's open in this one has to go too, or an answer that's on its way would keep it again.
  if (typeof window !== "undefined") keys.forEach((key) => window.dispatchEvent(new StorageEvent("storage", { key, newValue: null })));
}
