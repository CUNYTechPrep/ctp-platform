import { Badge } from "@/components/ui/badge";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { cn } from "@/lib/utils";

// Tailwind only generates classes it can see in full, so each role's classes
// are written out here rather than built from a string.
const roleClasses: Record<Role, string> = {
  FELLOW: "bg-role-fellow text-role-fellow-foreground",
  MENTOR: "bg-role-mentor text-role-mentor-foreground",
  ALUMNI: "bg-role-alumni text-role-alumni-foreground",
  STAFF: "bg-role-staff text-role-staff-foreground",
  EPL_PARTNER: "bg-role-epl-partner text-role-epl-partner-foreground",
  INSTRUCTOR: "bg-role-instructor text-role-instructor-foreground",
  TA: "bg-role-ta text-role-ta-foreground",
};

/** Every role somebody has, the main one first. An account that staff invited and that isn't finished has none. */
export function RoleBadges({ roles }: { roles: readonly Role[] }) {
  if (roles.length === 0) return <span className="text-muted-foreground">No role</span>;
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
    <Badge variant="outline" data-role={role} className={cn("border-transparent shadow", roleClasses[role], className)}>
      {ROLE_LABELS[role]}
    </Badge>
  );
}
