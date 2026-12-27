import { toast } from "sonner";

export type Sent = { ok: true; slug?: string } | { ok: false; /** The page shows something old, so it should load again. */ stale: boolean };

/** Sends one change about a cohort, and says how it went. */
export async function sendCohortChange(path: "" | "/drop" | "/members" | "/track" | "/partners" | "/finish", change: object, done: string | ((body: unknown) => string)): Promise<Sent> {
  try {
    const response = await fetch(`/api/admin/cohorts${path}`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(change) });
    const body = (await response.json().catch(() => null)) as { message?: string; slug?: string } | null;
    if (response.ok) {
      toast.success(typeof done === "string" ? done : done(body));
      return { ok: true, slug: body?.slug };
    }
    toast.error("Nothing was changed", { description: body?.message ?? "Try again in a moment." });
    return { ok: false, stale: response.status === 409 };
  } catch {
    toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    return { ok: false, stale: false };
  }
}
