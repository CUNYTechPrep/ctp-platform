import { toast } from "@/components/ui/sonner";
import type { StaffAccess } from "@/lib/permissions";

/** Sends a change of staff roles, and says how it went. False when the page should stay as it is. */
export async function saveStaffAccess(change: { userId: string; from: StaffAccess; to: StaffAccess; note: string }, done: string): Promise<boolean> {
  try {
    const response = await fetch("/api/admin/people/staff-access", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(change) });
    if (response.ok) {
      toast.success(done);
      return true;
    }
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    toast.error("Nothing was changed", { description: body?.message ?? "Try again in a moment." });
    return response.status === 409;
  } catch {
    toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    return false;
  }
}
