import { toast } from "@/components/ui/sonner";
import type { StaffAccess } from "@/lib/permissions";

/** Sends a change of staff roles, and says how it went. False when nothing was changed and the page should stay as it is, null when we couldn't tell, and "look-again" when the page showed something old. Without `done`, only an error is said. */
export async function saveStaffAccess(change: { userId: string; from: StaffAccess; to: StaffAccess; note: string }, done: string | null): Promise<"saved" | "look-again" | false | null> {
  try {
    const response = await fetch("/api/admin/people/staff-access", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(change) });
    if (response.ok) {
      if (done) toast.success(done);
      return "saved";
    }
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    toast.error("Nothing was changed", { description: body?.message ?? "Try again in a moment." });
    return response.status === 409 && "look-again";
  } catch {
    toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    return null;
  }
}
