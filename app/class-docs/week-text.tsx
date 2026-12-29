import type { ReactNode } from "react";

import { ProblemText } from "@/components/homework/problem-text";
import type { SyllabusWeek } from "@/lib/class-docs/service";
import { formatClassTime } from "@/lib/homework/weeks";
import { cn } from "@/lib/utils";

export const weekTitle = ({ week, text }: Pick<SyllabusWeek, "week" | "text">) => (text?.title ? `Week ${week}: ${text.title}` : `Week ${week}`);

/** Text that an instructor wrote. For a projector it's larger and as wide as the page. */
export const ClassWords = ({ children, large = false }: { children: string; large?: boolean }) => <ProblemText className={large ? "max-w-[70ch] gap-5 text-2xl leading-relaxed [&_h2]:text-3xl [&_h3]:text-2xl [&_pre]:text-xl" : undefined}>{children}</ProblemText>;

/** When the class is, who speaks, and what it's about. Nothing here is about one fellow. */
export function WeekText({ week: { at, inPerson, sprint, text }, large = false }: { week: SyllabusWeek; large?: boolean }) {
  const facts: [string, ReactNode][] = [
    ["Class", at ? `${formatClassTime(at)}, ${inPerson ? "in person" : "remote"}` : "No date yet"],
    ...(text?.speaker ? [["Speaker", text.speaker] as [string, ReactNode]] : []),
    ...(sprint ? [["Sprint", sprint.replace("Sprint ", "")] as [string, ReactNode]] : []),
  ];
  return (
    <div className={cn("grid", large ? "gap-8" : "gap-5")}>
      <dl className={cn("flex flex-wrap", large ? "gap-x-12 gap-y-4 text-2xl" : "gap-x-8 gap-y-3")}>
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt className={cn("text-muted-foreground", large ? "text-xl" : "text-sm")}>{name}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {text?.note && (
        <section aria-label="For this section" className="w-fit max-w-full rounded-lg bg-accent p-4 text-accent-foreground [&_a]:text-accent-foreground">
          <ClassWords large={large}>{text.note}</ClassWords>
        </section>
      )}
      {text?.body ? <ClassWords large={large}>{text.body}</ClassWords> : <p className={large ? "text-2xl" : undefined}>{text ? "There's no more about this week yet." : "Nothing is written about this week yet."}</p>}
    </div>
  );
}
