import { toast } from "@/components/ui/sonner";

export type Sent = { ok: true; slug?: string } | { ok: false; /** The page shows something old, so it should load again. */ stale: boolean };

type Done = string | ((body: unknown) => string);

/** Sends one change about a cohort, and says how it went. */
export const sendCohortChange = (path: "" | "/drop" | "/members" | "/track" | "/partners" | "/finish", change: object, done: Done) => send(`/api/admin/cohorts${path}`, change, done);
/** The same for one of its teams. */
export const sendTeamChange = (path: "" | "/members" | "/shared", change: object, done: Done) => send(`/api/admin/teams${path}`, change, done);

async function send(url: string, change: object, done: Done): Promise<Sent> {
  try {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(change) });
    const body = (await response.json().catch(() => null)) as { message?: string; slug?: string } | null;
    if (response.ok) {
      toast.success(typeof done === "string" ? done : done(body));
      return { ok: true, slug: body?.slug };
    }
    // 502 is a router that stopped answering: some keys can be paused by then.
    toast.error(response.status === 502 ? "It isn't done" : "Nothing was changed", { description: body?.message ?? "Try again in a moment." });
    return { ok: false, stale: response.status === 409 || response.status === 502 };
  } catch {
    toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    return { ok: false, stale: false };
  }
}

/** What the routes answer that pause or resume router keys. */
export const keysIn = (body: unknown) => {
  const { keys = 0, stillPaused = 0, kept = 0 } = (body ?? {}) as { keys?: number; stillPaused?: number; kept?: number };
  return { keys, stillPaused, kept };
};
export const someKeys = (keys: number) => (keys === 1 ? "one router key" : `${keys} router keys`);
