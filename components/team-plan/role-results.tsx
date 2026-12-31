import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { roleBadgeLabel } from "@/lib/badges/badges";
import { weeksInWords } from "@/lib/team-badges/board";
import type { RoleResult } from "@/lib/team-badges/role-badges";
import { aboutThem } from "@/lib/team-badges/role-checks";

import { CheckList } from "./check-list";

type Shown = Omit<RoleResult, "declined"> & { declined?: boolean };

const stateOf = ({ is, given, declined }: Shown) => (given ? "Badge given" : declined ? "Not for this sprint" : is === "met" ? "Requirements met" : is === "on now" ? "On now" : is === "waiting" ? "One more class counts" : is === "not met" ? "Not met" : "Not counted");

/** The roles of a fellow on a team, by sprint, and whether they met what each asks for. `decide` has the buttons for whoever gives the badges. */
export function RoleResults({ results, decide }: { results: Shown[]; /** Left out on the fellow's own page. */ decide?: (result: Shown) => ReactNode }) {
  const says = decide ? aboutThem : (text: string) => text;
  return (
    <ul className="grid divide-y divide-border">
      {results.map((result) => {
        const { teamId, team, sprint, weeks, role, is, going, why, checks, given, has } = result;
        const name = `${roleBadgeLabel(role)}, Sprint ${sprint}`;
        return (
          <li key={`${teamId} ${sprint} ${role}`} className="grid gap-3 py-5 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex flex-wrap items-center gap-2 font-heading text-lg font-semibold">
                  {name}
                  <Badge variant={given || is === "met" ? "default" : "secondary"}>{stateOf(result)}</Badge>
                </h3>
                <p className="text-sm text-muted-foreground">{team}, {weeksInWords(weeks)}</p>
              </div>
              {decide?.(result)}
            </div>
            {going && <p>{says(going)}</p>}
            {why && <p>{says(why)}</p>}
            {!given && has && <p>{decide ? "They have" : "You have"} this badge already.</p>}
            {!given && !has && !decide && is === "met" && <p>Your instructors and the CTP staff of your track decide, and give the badge.</p>}
            {checks.length > 0 && (
              <details open={decide !== undefined && !given}>
                <summary className="w-fit cursor-pointer font-medium text-link underline underline-offset-4">What it asks for<span className="sr-only">: {name}</span></summary>
                <div className="mt-3 grid gap-3">
                  <p>One good week in the sprint is enough.</p>
                  <CheckList label={`What ${name} asks for`} checks={checks.map((check) => ({ ...check, goal: says(check.goal), now: says(check.now) }))} over={is === "met" || is === "not met"} />
                </div>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
