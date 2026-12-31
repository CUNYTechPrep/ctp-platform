import type { ReactNode } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { ClassParts } from "@/components/ctp/class-parts";
import { ProblemText } from "@/components/homework/problem-text";
import { Badge } from "@/components/ui/badge";
import type { SyllabusWeek } from "@/lib/class-docs/service";
import { formatClassTime } from "@/lib/homework/weeks";
import { cn } from "@/lib/utils";

export const weekTitle = ({ week, text }: Pick<SyllabusWeek, "week" | "text">) => (text?.title ? `Week ${week}: ${text.title}` : `Week ${week}`);

/** Only instructors get a draft at all (lib/class-docs/service.ts). */
export const DraftNotice = ({ children }: { children?: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-2 text-sm">
    <Badge variant="outline">Draft</Badge> Only the instructors of your track see this. {children}
  </div>
);

/** Text from the file. For a projector it's larger and as wide as the page. */
export const ClassWords = ({ children, large = false }: { children: string; large?: boolean }) => <ProblemText className={large ? "max-w-[70ch] gap-5 text-2xl leading-relaxed [&_h2]:text-3xl [&_h3]:text-2xl [&_pre]:text-xl" : undefined}>{children}</ProblemText>;

/** When the class is, who speaks, and what it's about. Nothing here is about one fellow. */
export function WeekText({ week: { at, inPerson, sprint, text }, large = false }: { week: SyllabusWeek; large?: boolean }) {
  const facts: [string, string[]][] = [
    ["Class", [at ? `${formatClassTime(at)}, ${inPerson ? "in person" : "remote"}` : "No date yet"]],
    ...(text && text.speakers.length > 0 ? [[text.speakers.length === 1 ? "Speaker" : "Speakers", text.speakers] as [string, string[]]] : []),
    ...(sprint ? [["Sprint", [sprint.replace("Sprint ", "")]] as [string, string[]]] : []),
  ];
  // On the screen in class the week is the h1 of the page.
  const Heading = large ? "h2" : "h3";
  return (
    <div className={cn("grid", large ? "gap-8" : "gap-5")}>
      <dl className={cn("flex flex-wrap", large ? "gap-x-12 gap-y-4 text-2xl" : "gap-x-8 gap-y-3")}>
        {facts.map(([name, values]) => (
          <div key={name}>
            <dt className={cn("text-muted-foreground", large ? "text-xl" : "text-sm")}>{name}</dt>
            {values.map((value) => (
              <dd key={value} className="font-medium">
                {value}
              </dd>
            ))}
          </div>
        ))}
      </dl>
      {text && text.notes.length > 0 && (
        <section aria-label="For this section" className="w-fit max-w-full rounded-lg bg-accent p-4 text-accent-foreground [&_a]:text-accent-foreground">
          <ClassWords large={large}>{text.notes.join("\n\n")}</ClassWords>
        </section>
      )}
      {text && text.parts.length > 0 && (
        <section aria-labelledby="week-class" className="grid gap-2">
          <Heading id="week-class" className={cn("font-heading font-semibold", large ? "text-3xl" : "text-lg")}>
            In class
          </Heading>
          <ClassParts parts={text.parts} className={large ? cn("gap-2 pl-10 text-2xl", text.parts.length > 5 && "md:block md:columns-2 md:gap-16 md:*:mb-2 md:*:break-inside-avoid") : undefined} />
        </section>
      )}
      {text && text.dates.length > 0 && (
        <section aria-labelledby="week-dates" className="grid gap-2">
          <Heading id="week-dates" className={cn("font-heading font-semibold", large ? "text-3xl" : "text-lg")}>
            Dates
          </Heading>
          <ul className={cn("grid list-disc gap-1 pl-6", large && "text-2xl")}>
            {text.dates.map((date) => (
              <li key={date}>{date}</li>
            ))}
          </ul>
        </section>
      )}
      {/* A heading in the text is an h3. */}
      {large && text?.body && <h2 className="sr-only">About this week</h2>}
      {text?.body ? <ClassWords large={large}>{text.body}</ClassWords> : <p className={large ? "text-2xl" : undefined}>{text ? "There's no more about this week yet." : "Nothing is written about this week yet."}</p>}
      {text && text.links.length > 0 && (
        <section aria-labelledby="week-links" className="grid gap-2">
          <Heading id="week-links" className={cn("font-heading font-semibold", large ? "text-3xl" : "text-lg")}>
            Links
          </Heading>
          <ul className={cn("grid list-disc gap-1 pl-6", large && "text-2xl")}>
            {text.links.map(({ text: name, href }) => (
              <li key={`${name} ${href}`}>
                {/* Another site opens in its own tab, so the syllabus stays on the screen. */}
                <AppLink href={href} className="font-medium text-link underline underline-offset-4" {...(href.startsWith("https:") ? { target: "_blank", rel: "noreferrer" } : {})}>
                  {name}
                </AppLink>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
