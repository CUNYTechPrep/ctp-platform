import { toast } from "@/components/ui/sonner";
import type { RoleChange } from "@/lib/admin/role-change";

/** Sends a change of roles, and says how it went. "look-again" means the page showed roles they no longer have. */
export async function saveRoles(change: RoleChange, done: string): Promise<"saved" | "look-again" | "failed"> {
  try {
    const response = await fetch("/api/admin/people/roles", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(change) });
    if (response.ok) {
      toast.success(done);
      return "saved";
    }
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    toast.error("Nothing was changed", { description: body?.message ?? "Try again in a moment." });
    return response.status === 409 ? "look-again" : "failed";
  } catch {
    toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page to see their roles." });
    return "failed";
  }
}
