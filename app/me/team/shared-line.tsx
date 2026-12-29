import type { TeamProgress } from "@/lib/team-badges/service";

const LIST = new Intl.ListFormat("en", { type: "conjunction" });

/** The project a team builds with other teams, and which ones. */
export function SharedLine({ shared: { name, about, others } }: { shared: NonNullable<TeamProgress["shared"]> }) {
  return (
    <p className="max-w-prose break-words">
      You build <strong className="font-semibold">{name}</strong> together with {LIST.format(others.map((team) => team.name))}. <span className="text-muted-foreground">{about}</span>
    </p>
  );
}
