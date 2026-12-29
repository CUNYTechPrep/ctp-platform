import type { ClassChange, ClassSheet } from "@/lib/attendance/marks";

export type Sent = { ok: true; sheet: ClassSheet } | { ok: false; message: string; /** The class as it is now, when the server said no. */ sheet?: ClassSheet };

/** How long to wait for an answer. Everything that's tapped after it waits too. */
const TIME = 10_000;
/** These can't be sent twice without knowing: the second one can be about something else by then. */
const ONCE: ReadonlySet<ClassChange["do"]> = new Set(["answer", "confirm", "open-again"]);

/** Saves one change of a class, and gets the class as it is now. It goes on after the page is closed. */
export async function sendChange(classId: string, change: ClassChange): Promise<Sent> {
  const send = () => fetch(`/api/teaching/attendance/${encodeURIComponent(classId)}`, { method: "POST", keepalive: true, signal: AbortSignal.timeout(TIME), headers: { "content-type": "application/json" }, body: JSON.stringify(change) }).catch(() => null);
  let response = await send();
  if ((!response || response.status >= 500) && !ONCE.has(change.do)) response = await send();
  const body = (await response?.json().catch(() => null)) as { sheet?: ClassSheet; message?: string } | null | undefined;
  if (response?.ok && body?.sheet) return { ok: true, sheet: body.sheet };
  if (response?.status === 401) return { ok: false, message: "You're signed out, so that wasn't saved. Sign in again." };
  if (response?.status === 404) return { ok: false, message: "This class isn't here anymore, or it isn't yours to mark." };
  if (response && response.status < 500) return { ok: false, message: response.status === 409 && body?.message ? `Not saved. ${body.message}` : "That wasn't saved. Try again in a moment.", ...(body?.sheet ? { sheet: body.sheet } : {}) };
  // It can have been saved, and only the answer got lost.
  return { ok: false, message: "We can't reach the platform, so that may not be saved. Keep this page open and try again." };
}
