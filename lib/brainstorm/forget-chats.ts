// Forgets the Brainstorm chats that this browser keeps (kept-chat.ts). In a file of its own, because the menu on every page needs it when
// someone signs out.

export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export const CHATS = "ctp-brainstorm:";
export const chatKeys = (store: Store): string[] => Array.from({ length: store.length }, (_, at) => store.key(at)).filter((key) => key !== null).filter((key) => key.startsWith(CHATS));

/** For signing out, on a computer that others may use. A browser can refuse to look. */
export function forgetChats(store: () => Store = () => localStorage) {
  try {
    chatKeys(store()).forEach((key) => store().removeItem(key));
  } catch {
    // Then there are none.
  }
}
