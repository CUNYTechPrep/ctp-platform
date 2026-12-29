import type { ClassChange, ClassSheet } from "@/lib/attendance/marks";

export type Sent = { ok: true; sheet: ClassSheet } | { ok: false; message: string; /** The class as it is now, when the server said no. */ sheet?: ClassSheet };

/** Saves one change of a class, and gets the class as it is now. It goes on after the page is closed. */
export async function sendChange(classId: string, change: ClassChange): Promise<Sent> {
  const response = await fetch(`/api/teaching/attendance/${encodeURIComponent(classId)}`, { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(change) }).catch(() => null);
  const body = (await response?.json().catch(() => null)) as { sheet?: ClassSheet; message?: string } | null | undefined;
  if (response?.ok && body?.sheet) return { ok: true, sheet: body.sheet };
  if (response?.status === 401) return { ok: false, message: "You're signed out, so that wasn't saved. Sign in again." };
  if (response?.status === 404) return { ok: false, message: "This class isn't here anymore, or it isn't yours to mark." };
  if (response && response.status < 500) return { ok: false, message: response.status === 409 && body?.message ? `Not saved. ${body.message}` : "That wasn't saved. Try again in a moment.", ...(body?.sheet ? { sheet: body.sheet } : {}) };
  // It can have been saved, and only the answer got lost.
  return { ok: false, message: "We couldn't tell if that was saved. Try it again." };
}
