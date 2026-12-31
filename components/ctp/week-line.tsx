import { Check } from "lucide-react";

import { SwitchLink } from "@/components/ctp/switch-link";
import { cn } from "@/lib/utils";

const GROUP = "Weeks";
/** For a link to a week, here or next to it, like Next. */
export const weekSays = (week: number) => ({ words: `Week ${week}`, group: GROUP });

export type WeekStop = {
  week: number;
  href: string;
  /** "Feb 5". Null without a date. */
  date: string | null;
  is: "past" | "here" | "coming";
  /** A part without class after it, like "2 weeks off". */
  breakAfter?: string | null;
  /** One more word under it, like "Draft". */
  mark?: string;
};

const SAID = { past: "Done", here: null, coming: "Coming up" } as const;

/** The dot is decoration. The words under it say the same. */
function Dot({ is, large }: { is: WeekStop["is"]; large: boolean }) {
  return (
    <span aria-hidden="true" className={cn("relative z-10 flex items-center justify-center", large ? "h-14" : "h-9")}>
      <span
        data-slot="week-stop"
        data-is={is}
        className={cn(
          "flex items-center justify-center rounded-full border-primary",
          is === "here" ? cn("bg-highlight", large ? "size-14 border-[10px]" : "size-9 border-[7px]") : cn(is === "past" ? "bg-primary text-primary-foreground" : "bg-background", large ? "size-10 border-[7px]" : "size-6 border-[5px]"),
        )}
      >
        {is === "past" && <Check strokeWidth={4} className={large ? "size-6" : "size-3.5"} />}
      </span>
    </span>
  );
}

/**
 * The weeks of a semester as a subway line, with a link at each stop. The line goes on in the next row where there's no room for all of it.
 * `opened` is the week that's on the page now.
 */
export function WeekLine({ stops, opened, large = false, className }: { stops: readonly WeekStop[]; opened: number | null; /** For a projector. */ large?: boolean; className?: string }) {
  const track = cn("absolute bg-primary", large ? "top-6 h-2" : "top-4 h-1");
  return (
    <nav aria-label={GROUP} className={className}>
      <ol className={cn("grid", large ? "grid-cols-[repeat(auto-fit,minmax(5.4rem,1fr))] gap-y-6 text-xl" : "grid-cols-[repeat(auto-fit,minmax(4.25rem,1fr))] gap-y-4 text-sm")}>
        {stops.map(({ week, href, date, is, breakAfter, mark }, at) => {
          const last = at === stops.length - 1;
          return [
            <li key={week} className="relative">
              {at > 0 && <span aria-hidden="true" className={cn(track, "left-0 w-1/2")} />}
              {!last && <span aria-hidden="true" className={cn(track, "right-0 w-1/2")} />}
              <SwitchLink
                href={href}
                says={weekSays(week)}
                aria-current={week === opened ? "page" : undefined}
                className="group relative grid h-full content-start justify-items-center rounded-lg text-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Dot is={is} large={large} />
                <span className={cn("mt-1 grid justify-items-center rounded-md border-2 px-1 py-0.5 leading-tight group-hover:bg-muted", week === opened ? "border-foreground" : "border-transparent")}>
                  <span className={cn("font-semibold whitespace-nowrap", week === opened && "underline underline-offset-4")}>Week {week}</span>
                  {date && <span className="whitespace-nowrap text-muted-foreground">{date}</span>}
                  {SAID[is] && <span className="sr-only">{SAID[is]}</span>}
                  {mark && <span className="font-medium">{mark}</span>}
                </span>
                {is === "here" && <span className={cn("mt-1 rounded-md bg-highlight px-1.5 py-0.5 leading-tight font-semibold text-highlight-foreground", large ? "text-lg" : "text-xs")}>You are here</span>}
              </SwitchLink>
            </li>,
            breakAfter && !last && (
              <li key={`after-${week}`} data-slot="week-break" className="relative grid content-start justify-items-center text-center text-muted-foreground">
                <span aria-hidden="true" className={cn("absolute inset-x-0 border-dashed border-primary", large ? "top-6 border-t-8" : "top-4 border-t-4")} />
                <span className={cn("leading-tight", large ? "mt-16" : "mt-10.5")}>{breakAfter}</span>
              </li>
            ),
          ];
        })}
      </ol>
    </nav>
  );
}
