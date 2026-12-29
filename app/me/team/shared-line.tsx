import Link from "next/link";

import type { TeamProgress } from "@/lib/team-badges/service";

/** Where its features and theirs are on one page. */
const TIMELINE = "/me/team/timeline";
const LIST = new Intl.ListFormat("en", { type: "conjunction" });

/** The project a team builds with other teams, and which ones. */
export function SharedLine({ shared: { name, about, others }, timeline }: { shared: NonNullable<TeamProgress["shared"]>; /** Their own team is on it. */ timeline: boolean }) {
  return (
    <p className="max-w-prose break-words">
      You build <strong className="font-semibold">{name}</strong> together with {LIST.format(others.map((team) => team.name))}. <span className="text-muted-foreground">{about}</span>{" "}
      {timeline && <Link href={TIMELINE} className="text-link underline underline-offset-4">See the timeline of these teams</Link>}
    </p>
  );
}
