import type { Fit } from "@/lib/ai/backends";

/** What came of a change, or of asking what it would do. `over` is why it doesn't fit, when that's the reason. */
export type Answer = { ok: true; warnings: Fit[]; /** Whose keys would stop using a backend. */ stops?: string[] } | { ok: false; message: string; over: Fit[] };

/** Sends a change to one of the staff routes. With `check`, nothing changes, and the answer says what would. */
export async function sendChange(url: string, body: unknown, { method = "PUT", check = false }: { method?: "PUT" | "POST"; check?: boolean } = {}): Promise<Answer> {
  try {
    const response = await fetch(check ? `${url}?check=1` : url, { method, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    const answer = (await response.json().catch(() => null)) as { message?: string; warnings?: Fit[]; stops?: string[]; over?: Fit[] } | null;
    return response.ok ? { ok: true, warnings: answer?.warnings ?? [], ...(answer?.stops ? { stops: answer.stops } : {}) } : { ok: false, message: answer?.message ?? "That didn't work. Try again in a moment.", over: answer?.over ?? [] };
  } catch {
    return { ok: false, message: check ? "We couldn't check this. Look at your connection, then try again." : "We couldn't tell if that worked. Check your connection, then reload the page.", over: [] };
  }
}
