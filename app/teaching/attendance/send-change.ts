import type { ClassChange, ClassSheet } from "@/lib/attendance/marks";

export type Sent = { ok: true; sheet: ClassSheet } | { ok: false; message: string; /** It can have been saved, and only the answer got lost. */ lost?: true; /** The class as it is now, when the server said no. */ sheet?: ClassSheet };

/** How long to wait for an answer. Everything that's tapped after it waits too. */
const TIME = 10_000;
/** These can't be sent twice without knowing: by then the second one can be about something else, like a request that just came in. */
const ONCE: ReadonlySet<ClassChange["do"]> = new Set(["answer", "confirm", "open-again", "excuse", "camera-excuse"]);

const MAYBE = "We can't reach the platform, so that may not be saved. Keep this page open and try again.";

/** Saves one change of a class, and gets the class as it is now. It goes on after the page is closed. */
export async function sendChange(classId: string, change: ClassChange): Promise<Sent> {
  const send = () => fetch(`/api/teaching/attendance/${encodeURIComponent(classId)}`, { method: "POST", keepalive: true, signal: AbortSignal.timeout(TIME), headers: { "content-type": "application/json" }, body: JSON.stringify(change) }).catch(() => null);
  let response = await send();
  const again = (!response || response.status >= 500) && !ONCE.has(change.do);
  if (again) response = await send();
  const body = (await response?.json().catch(() => null)) as { sheet?: ClassSheet; message?: string } | null | undefined;
  if (response?.ok && body?.sheet) return { ok: true, sheet: body.sheet };
  // The second try was refused, and that says nothing about the first one.
  if (again && response && response.status >= 400 && response.status < 500) return { ok: false, lost: true, message: response.status === 401 ? "You're signed out, so that may not be saved. Sign in again." : "We can't tell if that was saved. Keep this page open and try again.", ...(body?.sheet ? { sheet: body.sheet } : {}) };
  if (response?.status === 401) return { ok: false, message: "You're signed out, so that wasn't saved. Sign in again." };
  if (response?.status === 404) return { ok: false, message: "This class isn't here anymore, or it isn't yours to mark." };
  // An answer that says it's saved and can't be read is lost too.
  if (response && !response.ok && response.status < 500) return { ok: false, message: response.status === 409 && body?.message ? `Not saved. ${body.message}` : "That wasn't saved. Try again in a moment.", ...(body?.sheet ? { sheet: body.sheet } : {}) };
  return { ok: false, lost: true, message: MAYBE };
}

/** Reads a class as it is now, or null when that doesn't work. */
export async function readClass(classId: string): Promise<ClassSheet | null> {
  const response = await fetch(`/api/teaching/attendance/${encodeURIComponent(classId)}`, { cache: "no-store", signal: AbortSignal.timeout(TIME), headers: { accept: "application/json" } }).catch(() => null);
  const body = response?.ok ? ((await response.json().catch(() => null)) as { sheet?: ClassSheet } | null) : null;
  return body?.sheet ?? null;
}
