import { AppLink } from "@/components/ctp/app-link";
import type { OwnClass } from "@/lib/class-docs/own-classes";
import { TRACK_LABELS } from "@/lib/permissions";

/** What class is about this week, with the way to the syllabus and the class docs. Someone in two tracks has one of these for each. */
export const OwnClasses = ({ classes }: { classes: readonly OwnClass[] }) =>
  classes.map(({ track, syllabus: { href, title, thisWeek, next }, docs }) => (
    <section key={`${track} ${href}`} aria-labelledby={`class-of-${track}`} className="grid gap-3">
      <h2 id={`class-of-${track}`} className="font-heading text-xl font-semibold">
        {classes.length > 1 ? `${TRACK_LABELS[track]} class` : "Class"}
      </h2>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
        <li className="relative p-4 hover:bg-muted/60">
          <p className="text-sm text-muted-foreground">{thisWeek ? "Syllabus, this week" : "Syllabus"}</p>
          <AppLink href={href} className="font-medium break-words after:absolute after:inset-0 hover:underline hover:underline-offset-4" {...(href.startsWith("https:") ? { target: "_blank", rel: "noreferrer" } : {})}>
            {title}
          </AppLink>
          <p className="text-sm text-muted-foreground">{next ?? "It's a document of its own, and opens in a new tab."}</p>
        </li>
        {docs.length > 0 && (
          <li className="p-4">
            <p className="text-sm text-muted-foreground">Class docs</p>
            <p className="flex flex-wrap gap-x-5 gap-y-1">
              {docs.map((page) => (
                <AppLink key={page.href} href={page.href} className="font-medium text-link underline underline-offset-4">
                  {page.title}
                </AppLink>
              ))}
            </p>
          </li>
        )}
      </ul>
    </section>
  ));
