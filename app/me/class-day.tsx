import Link from "next/link";

import { AppLink } from "@/components/ctp/app-link";
import { ClassParts } from "@/components/ctp/class-parts";
import { Button } from "@/components/ui/button";
import type { ClassDay } from "@/lib/class-day/service";
import { shortClassTime } from "@/lib/homework/weeks";

/** The class of today on top of the dashboard, with what to do before, during and after it. */
export const ClassDayCards = ({ classes, now }: { classes: readonly ClassDay[]; now: Date }) =>
  classes.map(({ id, week, section, startsAt, over, links, parts, noParts }) => (
    <section key={id} aria-labelledby={`class-${id}`} className="grid gap-4 rounded-xl border border-border bg-card p-5 text-card-foreground sm:p-6">
      <div>
        <h2 id={`class-${id}`} className="font-heading text-xl font-semibold">
          Week {week}, {section}
        </h2>
        <p className="text-muted-foreground">{over ? `Class was ${shortClassTime(startsAt)}.` : startsAt > now ? `Class starts ${shortClassTime(startsAt)}.` : `Class is on now. It started ${shortClassTime(startsAt)}.`}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {links.map(({ href, text }, index) => (
          <Button key={href} asChild variant={index === 0 ? "default" : "outline"}>
            <Link href={href}>{text}</Link>
          </Button>
        ))}
      </div>
      {!over && parts.length > 0 && (
        <div className="grid gap-1">
          <h3 className="font-medium">In class</h3>
          <ClassParts parts={parts} />
        </div>
      )}
      {noParts && (
        <p className="text-sm text-muted-foreground">
          The syllabus doesn&apos;t say what this class is made of.{" "}
          <AppLink href={noParts} className="font-medium text-link underline underline-offset-4">
            See what to add
          </AppLink>
        </p>
      )}
    </section>
  ));
