import type { ReactNode } from "react";

import { BadgePicture } from "@/components/ctp/fellow-badges";
import { LineStop, RouteLine } from "@/components/ctp/route-line";
import type { BadgeToSee, LadderStep, RoleStop } from "@/lib/badges/badges";
import { cn } from "@/lib/utils";

/** The picture is next to the words on a phone, and under the stop where the line runs across. */
function Stop({ is, badge, children }: { is: "done" | "here" | "ahead"; badge: BadgeToSee; children: ReactNode }) {
  return (
    <LineStop is={is}>
      <div className="flex min-h-14 items-start gap-3 sm:flex-col sm:items-center sm:gap-2">
        <div className="flex w-14 shrink-0 justify-center sm:h-20 sm:w-auto sm:items-center">
          <BadgePicture badge={badge} className={cn(is === "here" ? "size-14 sm:size-20" : "size-12 sm:size-16", is === "ahead" && "opacity-45 grayscale")} />
        </div>
        <div className="grid min-w-0 gap-0.5">{children}</div>
      </div>
    </LineStop>
  );
}

const About = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

/** The levels as a subway line, with where someone is now. `asks` is where the page says what the next one asks for. `northStar` goes at the end of the line. */
export function LevelLadder({ steps, asks, northStar = null }: { steps: LadderStep[]; asks?: string; northStar?: string | null }) {
  const next = steps.find(({ is }) => is === "ahead");
  return (
    <RouteLine label="Levels">
      {steps.map((step) => {
        const { badge, name, about, is } = step;
        return (
          <Stop key={badge.label} is={is === "behind" ? "done" : is} badge={badge}>
            <p className="font-semibold">
              {badge.label}, {name}
            </p>
            <p className="text-sm font-medium">{is === "here" ? "You're here" : is === "behind" ? "Reached" : step === next ? "Next stop" : "Later"}</p>
            {northStar !== null && step === steps.at(-1) ? (
              <div className="mt-1 rounded-lg bg-accent px-3 py-2 text-left text-sm text-accent-foreground">
                <p className="font-semibold">Your North Star</p>
                <p className="wrap-anywhere">{northStar}</p>
              </div>
            ) : (
              about && <About>{about}</About>
            )}
            {step === next && asks && (
              <a href={asks} className="text-sm text-link underline underline-offset-4">
                What {badge.label} asks for
              </a>
            )}
          </Stop>
        );
      })}
    </RouteLine>
  );
}

const ROLE_SAYS = { have: "You have it", met: "Requirements met", "not yet": "Not yet" } as const;

/** The role badges as a line of their own. They have no order, and none of them is a stop on the way to a level. */
export function RoleLine({ stops }: { stops: RoleStop[] }) {
  return (
    <RouteLine label="Role badges">
      {stops.map(({ badge, is }) => (
        <Stop key={badge.label} is={is === "have" ? "done" : "ahead"} badge={badge}>
          <p className="font-semibold">{badge.label}</p>
          <p className="text-sm font-medium">{ROLE_SAYS[is]}</p>
          {is === "met" && <About>Your instructors or CTP staff give it</About>}
        </Stop>
      ))}
    </RouteLine>
  );
}
