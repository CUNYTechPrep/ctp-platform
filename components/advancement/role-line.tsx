import { BadgePicture } from "@/components/ctp/fellow-badges";
import { LineStop, RouteLine } from "@/components/ctp/route-line";
import type { RoleStop } from "@/lib/badges/badges";
import { cn } from "@/lib/utils";

const ROLE_SAYS = { have: "You have it", met: "Requirements met", "not yet": "Not yet" } as const;

/** The role badges as a line of their own. They have no order, and none of them is a stop on the way to a level. */
export function RoleLine({ stops }: { stops: RoleStop[] }) {
  return (
    <RouteLine label="Role badges">
      {stops.map(({ badge, is }) => (
        <LineStop key={badge.label} is={is === "have" ? "done" : "ahead"}>
          {/* The picture is next to the words on a phone, and under the stop where the line runs across. */}
          <div className="flex min-h-14 items-start gap-3 sm:flex-col sm:items-center sm:gap-2">
            <div className="flex w-14 shrink-0 justify-center sm:h-20 sm:w-auto sm:items-center">
              <BadgePicture badge={badge} className={cn("size-12 sm:size-16", is !== "have" && "opacity-45 grayscale")} />
            </div>
            <div className="grid min-w-0 gap-0.5">
              <p className="font-semibold">{badge.label}</p>
              <p className="text-sm font-medium">{ROLE_SAYS[is]}</p>
              {is === "met" && <p className="text-sm text-muted-foreground">Your instructors or CTP staff give it</p>}
            </div>
          </div>
        </LineStop>
      ))}
    </RouteLine>
  );
}
