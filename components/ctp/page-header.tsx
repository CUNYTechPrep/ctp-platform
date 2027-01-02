import { ArrowLeft } from "lucide-react";
import type { ReactNode, Ref } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { Bar, BarFacts } from "@/components/ctp/top-bar";

/** The page it belongs under. */
export type BackTo = { href: string; text: string };

/** The top of a page: the bar with its title, where it belongs and what you can do there. A page with steps, or with one thing to do now, has a TopBar instead. */
export function PageHeader({
  back,
  art,
  title,
  facts,
  description,
  note,
  actions,
  className,
  titleRef,
}: {
  /** The way back, above the title. Not for a page that nothing is above of, like the ones in the site's menu. */
  back?: BackTo;
  /** A small picture before the title, like the badge of their level. */
  art?: ReactNode;
  title: ReactNode;
  /** A word or two next to the title, like the week. */
  facts?: ReactNode;
  description?: ReactNode;
  /** A small line under it, like who sees the page. */
  note?: ReactNode;
  /** Only what the page does. The way back goes in `back`. */
  actions?: ReactNode;
  className?: string;
  /** To move the focus to the title, when a step replaces the one before it on the same page. */
  titleRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <Bar className={className} inside="grid content-center gap-1.5 py-3 sm:min-h-15">
      {back && (
        <AppLink href={back.href} className="flex min-h-6 w-fit items-center gap-1 text-sm font-medium text-link hover:underline hover:underline-offset-4">
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" /> {back.text}
        </AppLink>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1">
          {art}
          <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="min-w-0 font-heading text-2xl font-semibold text-balance wrap-anywhere outline-none">{title}</h1>
          {facts && <BarFacts>{facts}</BarFacts>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {description ? <p className="max-w-3xl wrap-anywhere text-muted-foreground">{description}</p> : null}
      {note}
    </Bar>
  );
}
