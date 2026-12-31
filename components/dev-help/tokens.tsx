import { ROLES, ROLE_LABELS, type Role } from "@/lib/roles";

// Literal class names on purpose: Tailwind only generates classes it can read
// in full, so swatches must not build them from a variable.
const COLOR_SWATCHES = [
  { name: "background", className: "bg-background" },
  { name: "card", className: "bg-card" },
  { name: "popover", className: "bg-popover" },
  { name: "muted", className: "bg-muted" },
  { name: "secondary", className: "bg-secondary" },
  { name: "accent", className: "bg-accent" },
  { name: "foreground", className: "bg-foreground" },
  { name: "primary", className: "bg-primary" },
  { name: "primary-hover", className: "bg-primary-hover" },
  { name: "primary-foreground", className: "bg-primary-foreground" },
  { name: "highlight", className: "bg-highlight" },
  { name: "ring", className: "bg-ring" },
  { name: "border", className: "bg-border" },
  { name: "destructive", className: "bg-destructive" },
  { name: "success", className: "bg-success" },
  { name: "warning", className: "bg-warning" },
  { name: "info", className: "bg-info" },
  { name: "attention", className: "bg-attention" },
  { name: "link", className: "bg-link" },
  { name: "sidebar", className: "bg-sidebar" },
  { name: "bar", className: "bg-bar" },
  { name: "chart-1", className: "bg-chart-1" },
  { name: "chart-2", className: "bg-chart-2" },
  { name: "chart-3", className: "bg-chart-3" },
  { name: "chart-4", className: "bg-chart-4" },
  { name: "chart-5", className: "bg-chart-5" },
] as const;

const ROLE_SWATCHES: Record<Role, { token: string; className: string }> = {
  FELLOW: { token: "role-fellow", className: "bg-role-fellow text-role-fellow-foreground" },
  MENTOR: { token: "role-mentor", className: "bg-role-mentor text-role-mentor-foreground" },
  ALUMNI: { token: "role-alumni", className: "bg-role-alumni text-role-alumni-foreground" },
  STAFF: { token: "role-staff", className: "bg-role-staff text-role-staff-foreground" },
  EPL_PARTNER: { token: "role-epl-partner", className: "bg-role-epl-partner text-role-epl-partner-foreground" },
  INSTRUCTOR: { token: "role-instructor", className: "bg-role-instructor text-role-instructor-foreground" },
  TA: { token: "role-ta", className: "bg-role-ta text-role-ta-foreground" },
};

function Swatch({ name, className }: { name: string; className: string }) {
  return (
    <div className="flex flex-col gap-2">
      <div className={`h-16 rounded-md border border-border ${className}`} />
      <div className="text-sm">
        <p className="font-medium">{name}</p>
        <p className="font-mono text-xs text-muted-foreground">--{name}</p>
      </div>
    </div>
  );
}

function RoleSwatch({ role }: { role: Role }) {
  const swatch = ROLE_SWATCHES[role];
  return (
    <div className="flex flex-col gap-2">
      <div className={`flex h-16 items-end rounded-md p-2 ${swatch.className}`}>
        <span className="text-sm font-medium">Aa</span>
      </div>
      <div className="text-sm">
        <p className="font-medium">{ROLE_LABELS[role]}</p>
        <p className="font-mono text-xs text-muted-foreground">--{swatch.token}</p>
      </div>
    </div>
  );
}

/** Every colour, by its name. */
export function ColorTokens() {
  return (
    <div className="grid grid-cols-2 my-5 gap-4 sm:grid-cols-3 lg:grid-cols-6">
      {COLOR_SWATCHES.map((swatch) => (
        <Swatch key={swatch.name} name={swatch.name} className={swatch.className} />
      ))}
    </div>
  );
}

/** The colour of each role that comes with an account. */
export function RoleColors() {
  return (
    <div className="grid grid-cols-2 my-5 gap-4 sm:grid-cols-4 lg:grid-cols-7">
      {ROLES.map((role) => (
        <RoleSwatch key={role} role={role} />
      ))}
    </div>
  );
}

/** Each size of type. */
export function TypeScale() {
  return (
    <div className="flex flex-col my-5 gap-4">
      <p className="font-heading text-5xl font-semibold tracking-tight">Display 48</p>
      <p className="font-heading text-4xl font-semibold tracking-tight">Heading 1 · 36</p>
      <p className="font-heading text-3xl font-semibold">Heading 2 · 30</p>
      <p className="font-heading text-2xl font-semibold">Heading 3 · 24</p>
      <p className="font-heading text-xl font-semibold">Heading 4 · 20</p>
      <p className="text-lg">Lead paragraph · 18. Fellows learn software engineering with mentors and alumni.</p>
      <p className="text-base">Body · 16. The quick brown fox jumps over the lazy dog.</p>
      <p className="text-sm text-muted-foreground">Small muted text · 14. Used for descriptions and hints.</p>
      <p className="font-mono text-sm">Code · 14. if (left !== right) return 0;</p>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">Caption · 12, uppercase</p>
    </div>
  );
}
