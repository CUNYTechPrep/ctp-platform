import { useSyncExternalStore, type KeyboardEvent } from "react";

const TOUCH = "(pointer: coarse)";

function listen(onChange: () => void) {
  const query = matchMedia(TOUCH);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Whether this key sends what's in a message box. Shift + Enter starts a new line, and on a phone or a tablet Enter
 * does too, because the keyboard there has no other way to. While an accent or a character is being put together, Enter belongs to that.
 */
export const enterSends = (event: KeyboardEvent) => event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !matchMedia(TOUCH).matches;

/** Says what Enter does in the box, beside its Send button. */
export function EnterNote({ id }: { id: string }) {
  const touch = useSyncExternalStore(listen, () => matchMedia(TOUCH).matches, () => false);
  return (
    <span id={id} className="text-sm text-muted-foreground">
      {touch ? "Enter starts a new line. The Send button sends." : "Enter sends. Shift and Enter starts a new line."}
    </span>
  );
}
