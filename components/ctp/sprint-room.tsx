import { Check, Circle, GitPullRequest, TriangleAlert } from "lucide-react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { Badge } from "@/components/ui/badge";
import { SIZES, type Size } from "@/lib/team-plan/sizes";
import { cn } from "@/lib/utils";

/*
 * A sprint as a room: a lane for each person, and cards as wide as the work is big. A small one is half a week, a medium one a week and a large one the
 * whole sprint. It only has the sprint that's on now or comes next: what doesn't fit goes to the Backlog. On a phone the weeks are beside each other, and a card is as wide as its week.
 * What a place or a width shows, every card says in words too, because a screen reader hears no widths.
 */

/** Where something is: a week of the sprint from 0, and for something small which half of it. */
export type Spot = { week: number; half?: 1 | 2 };

const NAMES = "md:grid-cols-[9.25rem_minmax(0,1fr)] md:gap-3";
const COLUMNS = "grid-cols-(--room-phone) md:grid-cols-(--room)";
/** Its columns, on a wide screen and on a phone. */
const HERE = "col-(--col-phone) md:col-(--col)";

/** The first half week it takes, and the one after its last. */
const halves = (at: Spot, size: Size | null): [number, number] => {
  const from = at.week * 2 + (at.half === 2 ? 1 : 0);
  return [from, from + (size === "small" ? 1 : 2)];
};
const css = (col: string, phone: string) => ({ "--col": col, "--col-phone": phone }) as CSSProperties;
function place(at: Spot, size: Size | null): CSSProperties {
  if (size === "large") return css("1 / span var(--halves)", "1 / -1");
  const [from, to] = halves(at, size);
  return css(`${from + 1} / span ${to - from}`, `${at.week + 1}`);
}

export type RoomWeek = { /** "Week 1" */ name: string; /** "due Fri, Mar 12" */ due?: string; /** It's on now. */ now?: boolean };

export function SprintRoom({ label, weeks, today, children, className }: {
  /** "Sprint 2" */
  label: string;
  weeks: readonly RoomWeek[];
  /** A line for today, in half weeks from the start of the sprint: 1.5 is in the second half of the first week. */
  today?: { at: number; says: string };
  /** A Lane for each person. */
  children: ReactNode;
  className?: string;
}) {
  const count = weeks.length * 2;
  return (
    <section
      aria-label={label}
      className={cn("grid min-w-0 gap-2", className)}
      style={{ "--halves": count, "--room": `repeat(${count}, minmax(0, 1fr))`, "--room-phone": `repeat(${weeks.length}, minmax(0, 1fr))` } as CSSProperties}
    >
      <div className={cn("grid", NAMES)}>
        <div className="hidden md:block" />
        <div className={cn("grid gap-1.5 md:gap-0", COLUMNS)}>
          {weeks.map(({ name, due, now }, week) => (
            <p key={name} style={place({ week }, "medium")} className={cn("border-b-3 pb-1.5 text-sm md:mr-1.5 md:px-1.5", HERE, now ? "border-primary" : "border-foreground")}>
              <span className="font-semibold">{name}</span>
              {now && <span className="sr-only">, now</span>}
              {due && <span className="text-muted-foreground max-md:block md:ml-2">{due}</span>}
            </p>
          ))}
        </div>
      </div>
      {today && <p className="sr-only">{today.says}</p>}
      <div className={cn("relative grid gap-3 md:gap-2", today && "md:pt-7")}>
        {children}
        {today && (
          <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 hidden md:grid", NAMES)}>
            <div className="col-start-2 grid grid-cols-(--room)">
              <div className="relative col-[1/span_var(--halves)]">
                <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-primary" style={{ left: `${(today.at / count) * 100}%` }} />
                <span className="absolute top-0 -translate-x-1/2 rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-primary-foreground" style={{ left: `${(today.at / count) * 100}%` }}>{today.says}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export function Lane({ name, image, tag, note, full = false, other = false, children }: {
  name: string;
  image?: string | null;
  /** Their role in this sprint, like "TPM". */
  tag?: string;
  /** "Room for 2", "3 cards" */
  note?: ReactNode;
  /** They have more than fits. The note says so. */
  full?: boolean;
  /** Another team that this one waits for. Its lane steps back. */
  other?: boolean;
  /** SizeCard, AwayBlock and FreePlace. */
  children?: ReactNode;
}) {
  return (
    <div role="group" aria-label={name} className={cn("grid min-w-0 gap-1.5", NAMES)}>
      <div className="flex min-w-0 items-center gap-2.5">
        {/* The name is next to it. */}
        <span aria-hidden="true"><UserAvatar name={name} image={image} /></span>
        <div className="min-w-0 max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-2">
          <div className="flex flex-wrap items-center gap-x-1.5">
            <h3 className="font-semibold wrap-anywhere">{name}</h3>
            {tag && <Badge variant="secondary">{tag}</Badge>}
          </div>
          {note && <p className={cn("text-sm", full ? "font-semibold text-attention" : "text-muted-foreground")}>{note}</p>}
        </div>
      </div>
      <div className={cn("relative min-w-0 rounded-xl p-1.5 md:border-0 md:bg-transparent md:p-0", other ? "border border-dashed border-input" : "bg-muted")}>
        <div aria-hidden="true" className="absolute inset-0 hidden grid-cols-(--room) md:grid">
          {/* A line where a week starts. */}
          <span className={cn("col-[1/span_var(--halves)] rounded-xl bg-[linear-gradient(to_right,var(--background)_2px,transparent_2px)] [background-position:-1px_0] [background-size:calc(200%/var(--halves))_100%]", other ? "border border-dashed border-input" : "bg-muted")} />
        </div>
        <ul className={cn("relative grid min-h-11 grid-flow-row-dense gap-1.5 md:min-h-17 md:gap-0", COLUMNS)}>{children}</ul>
      </div>
    </div>
  );
}

/** How a card stands. `new` isn't on GitHub yet, and `planned` is, before the sprint starts. */
export type CardState = "new" | "planned" | "open" | "review" | "done";
const SAYS = { open: "Open", review: "Waits for a review", done: "Done" } as const;
const ICONS = { open: Circle, review: GitPullRequest, done: Check } as const;

const Late = ({ className, style }: { className: string; style?: CSSProperties }) => (
  <span aria-hidden="true" style={style} className={cn("stripes-late flex items-center justify-center overflow-hidden border border-destructive text-xs font-semibold text-foreground", className)}>Overdue</span>
);

type SizeCardProps = Omit<ComponentProps<"li">, "title"> & {
  title: string;
  size: Size | null;
  at: Spot;
  /** Where it is, in words, like "Week 1". Only a screen reader hears it. */
  when: string;
  is: CardState;
  /** The line under the title. Without it, how the card stands, or its size before the sprint. */
  says?: ReactNode;
  /** It's late, or can't be done like this. `says` has to say what's wrong. */
  trouble?: boolean;
  /** Past the day it was due. Stripes go from its end to today, in half weeks like the `today` of the room. */
  overdue?: { today: number; /** Another card is in that part too. Then the stripes are a strip above it. */ shared?: boolean };
  /** It's picked up, to go somewhere else. */
  picked?: boolean;
  href?: string;
  /** Opens the card, where that's on the same page. */
  onOpen?: () => void;
  /** Buttons under it. */
  children?: ReactNode;
};

/** One piece of work in a lane, as wide as it's big. */
export function SizeCard({ title, size, at, when, is, says, trouble = false, overdue, picked = false, href, onOpen, children, className, style, ...rest }: SizeCardProps) {
  const planning = is === "new" || is === "planned";
  const Icon = trouble ? TriangleAlert : planning ? null : ICONS[is];
  const end = size === "large" ? null : halves(at, size)[1];
  const past = overdue && end !== null && overdue.today > end ? overdue.today - end : 0;
  const reach = Math.ceil(past);
  const opens = "text-left font-medium wrap-anywhere outline-none after:absolute after:inset-0 after:rounded-[inherit] hover:underline hover:underline-offset-4 focus-visible:after:ring-2 focus-visible:after:ring-ring";
  return (
    <>
      <li
        data-slot="size-card"
        data-is={is}
        style={{ ...place(at, size), ...style }}
        className={cn(
          "relative flex min-w-0 flex-col justify-center gap-0.5 rounded-md border bg-card px-3 py-2 text-sm text-card-foreground shadow-xs md:m-1.25",
          HERE,
          is === "new" ? "border-dashed border-input" : is === "done" ? "border-input/50 bg-transparent text-muted-foreground shadow-none" : "border-border",
          trouble && "border-2 border-solid border-attention",
          past > 0 && cn("border border-solid border-destructive md:mr-0 md:rounded-r-none", overdue?.shared && "md:row-span-2"),
          picked && "outline-3 outline-offset-1 outline-ring",
          className,
        )}
        {...rest}
      >
        {href !== undefined ? <AppLink href={href} className={opens}>{title}</AppLink> : onOpen ? <button type="button" onClick={onOpen} className={cn(opens, "cursor-pointer")}>{title}</button> : <p className="font-medium wrap-anywhere">{title}</p>}
        <span className="sr-only">{when}{is === "new" && ", not on GitHub yet"}{past > 0 && ", overdue"}.</span>
        <p className={cn("flex items-start gap-1.5 text-xs leading-4", trouble ? "font-semibold text-attention" : "text-muted-foreground")}>
          {Icon && <Icon aria-hidden="true" className={cn("mt-px size-3.5 shrink-0", is === "done" && !trouble && "text-success")} strokeWidth={2.5} />}
          <span className="min-w-0 wrap-anywhere">{says ?? (is === "new" || is === "planned" ? (size ? SIZES[size].name : "No size") : SAYS[is])}</span>
        </p>
        {children && <div className="relative z-10 mt-1.5 flex flex-wrap gap-1.5">{children}</div>}
        {past > 0 && <Late className="-mx-3 mt-1.5 -mb-2 h-7 rounded-b-[inherit] border-x-0 border-b-0 md:hidden" />}
      </li>
      {past > 0 && (
        <li aria-hidden="true" style={css(`${end! + 1} / span ${reach}`, "auto")} className={cn("hidden min-w-0 md:col-(--col) md:flex", overdue?.shared ? "md:mt-1.25" : "md:my-1.25")}>
          <Late className={cn("min-w-18 border-l-0", overdue?.shared && "h-6")} style={{ width: `${(past / reach) * 100}%` }} />
        </li>
      )}
    </>
  );
}

/** Someone isn't there for a part of the sprint. It never says why. */
export function AwayBlock({ at, size = "medium", when }: { at: Spot; size?: Size; /** Which part, in words. */ when: string }) {
  return (
    <li style={place(at, size)} className={cn("stripes-away flex min-h-11 items-center justify-center rounded-md text-sm md:m-1.25", HERE)}>
      Away<span className="sr-only">, {when}</span>
    </li>
  );
}

/** Room for one more. With `onPut` it's a button, for the card that's picked up. */
export function FreePlace({ at, size = "small", when, onPut }: { at: Spot; size?: Size; /** Whose lane and which part, in words, like "Fatima, Week 1". */ when: string; onPut?: () => void }) {
  if (!onPut) return <li aria-hidden="true" style={place(at, size)} className={cn("m-1.25 rounded-md bg-card/55 max-md:hidden", HERE)} />;
  return (
    <li style={place(at, size)} className={cn("grid md:m-1.25", HERE)}>
      <button type="button" onClick={onPut} className="min-h-11 cursor-pointer rounded-md border-2 border-dashed border-primary bg-card px-2 text-sm font-semibold text-primary outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
        Fits here<span className="sr-only"> ({when})</span>
      </button>
    </li>
  );
}

/** Between two lanes: something in one waits for something in the other, and there's no time between them. The card that waits has to say it too, because a phone has no room for the line. */
export function WaitsFor({ from, to, weeks, says }: { /** Where the line starts and ends, in half weeks from the start of the sprint. */ from: number; to: number; /** How many weeks the room has. */ weeks: number; /** "Live noise level waits for Noise data" */ says: string }) {
  const x = (at: number) => (at / (weeks * 2)) * 100;
  return (
    <div className={cn("-my-4 hidden md:grid", NAMES)}>
      <svg role="img" aria-label={says} viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none relative z-10 col-start-2 h-10 w-full overflow-visible" fill="none">
        <path d={`M${x(from)} 0 C${x(from)} 60 ${x(to)} 40 ${x(to)} 100`} className="stroke-attention" strokeWidth="4" strokeLinecap="round" strokeDasharray="0.1 8" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

/** A word of help right under the lane it's about, with what they can do. For the light guide: one at a time, and it goes away with one press. */
export function RoomHint({ at, size = "medium", children, actions }: { at: Spot; size?: Size; children: ReactNode; /** One or two small buttons. */ actions?: ReactNode }) {
  return (
    <div className={cn("grid", NAMES)}>
      <div className={cn("grid md:col-start-2", COLUMNS)}>
        <div style={place(at, size)} className={cn("rounded-xl bg-bar shadow-lg", HERE)}>
          <div role="note" className="dark flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 text-sm text-foreground">
            <div className="min-w-0 flex-1 basis-48">{children}</div>
            {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
