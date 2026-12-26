import { Badge } from "@/components/ui/badge";
import { canHaveAccount, ROLE_LABELS, type AccountRole, type Role } from "@/lib/roles";
import { cn } from "@/lib/utils";

// Tailwind only generates classes it can see in full, so each role's classes
// are written out here rather than built from a string.
const roleClasses: Record<AccountRole, string> = {
  FELLOW: "bg-role-fellow text-role-fellow-foreground",
  MENTOR: "bg-role-mentor text-role-mentor-foreground",
  ALUMNI: "bg-role-alumni text-role-alumni-foreground",
  STAFF: "bg-role-staff text-role-staff-foreground",
  EPL_PARTNER: "bg-role-epl-partner text-role-epl-partner-foreground",
};

/** For a role that has no account and no colour, because the database still has two of those. */
const plainClasses = "bg-secondary text-secondary-foreground";

/** Every role somebody has, the main one first. */
export function RoleBadges({ roles }: { roles: readonly Role[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {roles.map((role) => (
        <RoleBadge key={role} role={role} />
      ))}
    </div>
  );
}

export function RoleBadge({ role, className }: { role: Role; className?: string }) {
  // The outline variant has no background hover rule, so the role colour stays
  // put on hover. `shadow` keeps the look of the default variant.
  return (
    <Badge variant="outline" data-role={role} className={cn("border-transparent shadow", canHaveAccount(role) ? roleClasses[role] : plainClasses, className)}>
      {ROLE_LABELS[role]}
    </Badge>
  );
}
