import type { TeamProgress } from "@/lib/team-badges/service";

const LIST = new Intl.ListFormat("en", { type: "conjunction" });

/** Which teams staff connected theirs with, and what for: one project, or a look at each other's. */
export function SharedLine({ shared: { name, about, others } }: { shared: NonNullable<TeamProgress["shared"]> }) {
  return (
    <p className="max-w-prose break-words">
      <strong className="font-semibold">{name}</strong> connects your team with {LIST.format(others.map((team) => team.name))}. <span className="text-muted-foreground">{about}</span>
    </p>
  );
}
