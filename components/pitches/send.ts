import type { PitchPage } from "@/lib/pitches/rules";

/** So bad wifi doesn't lock the form. */
const WAIT_MS = 15_000;
export const NO_ANSWER = "The platform isn't answering, so this may not be saved. What you wrote is still here. Try again in a moment.";
export const TRY_AGAIN = "That didn't work. Try again in a moment.";

export type Answer = { ok: boolean; /** Someone changed it meanwhile. */ clash: boolean; /** What's true now. */ page?: PitchPage; message?: string; field?: string };

/** Asks the platform about one homework item. Null when there's no telling whether it arrived. */
export async function post(itemId: string, what: "pitch" | "vote" | "excuse", body: object): Promise<Answer | null> {
  const response = await fetch(`/api/homework/items/${encodeURIComponent(itemId)}/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(WAIT_MS) }).catch(() => null);
  if (!response) return null;
  // The time can also run out halfway through the answer. And without words of ours something broke, maybe after it was saved.
  const answer = (await response.json().catch(() => null)) as Omit<Answer, "ok" | "clash"> | null;
  return answer && (response.ok || answer.message) ? { ...answer, ok: response.ok, clash: response.status === 409 } : null;
}
