import { Check, Clock, TriangleAlert } from "lucide-react";
import type { ReactNode, Ref } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { cn } from "@/lib/utils";

/** One stop of the line. Without `href` or `onPick` it can't be pressed. */
export type BarStep = { /** One or two words, and different from the others. */ text: string; is: "done" | "here" | "ahead"; href?: string; /** A round picture in place of the dot, like the badge of a level. */ art?: ReactNode; /** For a step that's on the same page. */ onPick?: () => void };
export type BarLine = { /** What the steps are of, like "Homework of Week 5". */ label: string; steps: readonly BarStep[] };

const SAID = { done: "done", here: null, ahead: "coming up" } as const;

/** The dot, or on a phone a piece of the line. Both are decoration: the words say the same. */
function Dot({ is, art, trouble }: { is: BarStep["is"]; art?: ReactNode; trouble: boolean }) {
  return (
    <>
      <span aria-hidden="true" className={cn("h-1.5 w-full rounded-full sm:hidden", is === "done" ? "bg-primary" : is === "here" ? "bg-highlight" : "bg-input/50")} />
      {art ? <span aria-hidden="true" data-slot="bar-stop" data-is={is} className={cn("hidden rounded-full *:rounded-full sm:block", is === "here" ? "ring-4 ring-highlight *:size-12" : "*:size-9", is === "ahead" && "opacity-60 grayscale")}>{art}</span> : <span
        aria-hidden="true"
        data-slot="bar-stop"
        data-is={is}
        className={cn(
          "hidden shrink-0 items-center justify-center rounded-full sm:flex",
          is === "here" ? cn("size-6.5 border-5 bg-highlight", trouble ? "border-attention" : "border-primary") : cn("size-5 border-4", is === "done" ? "border-primary bg-primary text-primary-foreground" : "border-input"),
        )}
      >
        {is === "done" && <Check strokeWidth={4} className="size-3" />}
      </span>}
    </>
  );
}

/** The steps across. On a phone each one is a piece of a line, and the words under it say where they are. */
function Line({ line: { label, steps }, trouble }: { line: BarLine; trouble: boolean }) {
  const at = steps.findIndex(({ is }) => is === "here");
  const stop = "flex min-h-6 w-full items-center gap-2 rounded-full text-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:min-h-8 sm:w-auto sm:pr-2";
  return (
    <nav aria-label={label} className="min-w-0 max-sm:w-full">
      <ol className={cn("flex gap-1 sm:flex-wrap sm:items-center", steps.some(({ art }) => art) && "sm:gap-2 sm:p-1.5")}>
        {steps.map(({ text, is, href, onPick, art }, index) => {
          const current = is === "here" ? ("step" as const) : undefined;
          const says = is === "here" ? "font-semibold text-foreground" : "font-medium text-muted-foreground";
          const inside = (
            <>
              <Dot is={is} art={art} trouble={trouble} />
              <span className="max-sm:sr-only">{text}</span>
              {SAID[is] && <span className="sr-only"> ({SAID[is]})</span>}
            </>
          );
          return (
            <li key={text} className="flex min-w-0 flex-1 items-center gap-1 sm:flex-none">
              {index > 0 && <span aria-hidden="true" className={cn("hidden h-1 w-4 shrink-0 sm:block lg:w-9", is === "ahead" ? "bg-input/50" : "bg-primary")} />}
              {href !== undefined ? (
                <AppLink href={href} aria-current={current} className={cn(stop, says, "hover:text-foreground hover:underline hover:underline-offset-4")}>{inside}</AppLink>
              ) : onPick ? (
                <button type="button" aria-current={current} onClick={onPick} className={cn(stop, says, "cursor-pointer hover:text-foreground hover:underline hover:underline-offset-4")}>{inside}</button>
              ) : (
                <span aria-current={current} className={cn(stop, says)}>{inside}</span>
              )}
            </li>
          );
        })}
      </ol>
      <p aria-hidden="true" className="text-sm font-medium sm:hidden">{at < 0 ? `${steps.filter(({ is }) => is === "done").length} of ${steps.length} done` : `${steps[at]!.text}, ${at + 1} of ${steps.length}`}</p>
    </nav>
  );
}

/**
 * What every bar is made of. It's dark in both themes, and what's in it gets the tokens of the dark theme, so a Button, a link or a Badge works in it as it is.
 * It's the first thing on its page. There it starts right under the header (app/layout.tsx looks for data-top-bar) and goes to the right edge of the screen,
 * and on the left to the menu, or to the edge where the menu is behind its button. A shadow makes it that wide, because that can't make the page scroll sideways.
 */
export function Bar({ className, inside, children }: { /** The space under it: `mb-0` for a page that goes on right away. */ className?: string; inside?: string; children: ReactNode }) {
  return (
    <header data-slot="top-bar" data-top-bar data-wide className={cn("mb-6 rounded-xl bg-bar px-4 on-page:rounded-none on-page:px-0 on-page:shadow-[0_0_0_100vmax_var(--bar)] on-page:[clip-path:inset(0_-100vmax_0_var(--bar-left,-100vmax))] sm:px-6 sm:on-page:px-0", className)}>
      <div className={cn("dark text-foreground", inside)}>{children}</div>
    </header>
  );
}

export const BarFacts = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">{children}</div>;

/** When it's due, for the facts of a bar. */
export const BarDue = ({ children }: { /** "Due Fri at 3:00 PM" */ children: ReactNode }) => (
  <span className="flex items-center gap-1.5">
    <Clock className="size-4 shrink-0" aria-hidden="true" />
    <span>{children}</span>
  </span>
);

type Props = {
  /** Only where there are steps. */
  line?: BarLine;
  /** Short facts on the right, like the week. */
  facts?: ReactNode;
  /** The one thing to do now, and at most one more beside it. */
  actions?: ReactNode;
  className?: string;
};

/**
 * The top of a page that has something to do now: where they are, what's next and the button for it. It has the page's first-level heading.
 * Without steps there's no line. For a page they work in, use ThinBar. Every other page has a PageHeader, which is the thin bar with a title.
 */
export function TopBar({ line, name, facts, title, titleRef, lead, note, trouble = false, actions, className, children }: Props & {
  /** Where they are, when there's no line, like "Night Owls, Sprint 2". */
  name?: ReactNode;
  /** What's going on, or a question to answer. */
  title: ReactNode;
  /** To move the focus to the title when a step replaces the one before it. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** The one line that matters most, after a word that says what it is, like "Next" or "Why". */
  lead?: { word: string; text: ReactNode };
  /** A quiet line under it. */
  note?: ReactNode;
  /** Something is in the way at this step. The title says what. */
  trouble?: boolean;
  /** Something under it, as wide as the bar, like how far a sprint is. */
  children?: ReactNode;
}) {
  return (
    <Bar className={className} inside="grid gap-3 py-4 sm:gap-2.5 sm:pt-3">
      {(line || name || facts) && (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 sm:min-h-8">
          {line ? <Line line={line} trouble={trouble} /> : name && <div className="text-sm text-muted-foreground">{name}</div>}
          {facts && <BarFacts>{facts}</BarFacts>}
        </div>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-7">
        <div className="grid min-w-0 gap-1.5">
          <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="flex items-center gap-3 font-heading text-2xl leading-tight font-semibold outline-none sm:text-3xl">
            {trouble && <TriangleAlert className="size-7 shrink-0 text-attention" aria-hidden="true" />}
            <span className="min-w-0 text-balance wrap-anywhere">{title}</span>
          </h1>
          {lead && (
            <div className="flex items-baseline gap-2">
              <span className="shrink-0 rounded-full bg-highlight px-2.5 py-0.5 text-xs font-semibold text-highlight-foreground">{lead.word}</span>
              <span className="min-w-0 wrap-anywhere">{lead.text}</span>
            </div>
          )}
          {note && <div className="text-sm text-muted-foreground">{note}</div>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2.5 max-sm:*:w-full">{actions}</div>}
      </div>
      {children}
    </Bar>
  );
}

/** The bar in one row, for a step that people work in, like a problem. The page has its own title under it (PageTitle), so there's room for the work. */
export function ThinBar({ line, facts, actions, className }: Props & { line: BarLine }) {
  return (
    <Bar className={className} inside="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-2.5 sm:min-h-14">
      <Line line={line} trouble={false} />
      {(facts || actions) && (
        <div className="flex flex-wrap items-center gap-x-4.5 gap-y-2">
          {facts && <BarFacts>{facts}</BarFacts>}
          {actions}
        </div>
      )}
    </Bar>
  );
}

/** The title of a page under a ThinBar. */
export function PageTitle({ over, title, about }: { /** What it's a part of, like "Week 5, coding". */ over?: ReactNode; title: ReactNode; about?: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-1.5">
      {over && <p className="text-sm font-medium text-muted-foreground">{over}</p>}
      <h1 className="font-heading text-2xl font-semibold text-balance wrap-anywhere sm:text-3xl">{title}</h1>
      {about && <div className="max-w-prose">{about}</div>}
    </div>
  );
}
