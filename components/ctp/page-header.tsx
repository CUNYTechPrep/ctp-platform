import { ArrowLeft } from "lucide-react";
import type { ReactNode, Ref } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { cn } from "@/lib/utils";

/** The page it belongs under. */
export type BackTo = { href: string; text: string };

export function PageHeader({
  back,
  title,
  description,
  note,
  actions,
  className,
  titleRef,
}: {
  /** The way back, above the title. Not for a page that nothing is above of, like the ones in the site's menu. */
  back?: BackTo;
  title: ReactNode;
  description?: ReactNode;
  /** A small line under it, like who sees the page. */
  note?: ReactNode;
  /** Only what the page does. The way back goes in `back`. */
  actions?: ReactNode;
  className?: string;
  /** To move the focus to the title, when a step replaces the one before it on the same page. */
  titleRef?: Ref<HTMLHeadingElement>;
}) {
  const header = (
    <header className={cn("flex flex-col gap-4 pb-6 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="flex min-w-0 flex-col gap-2">
        <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="font-heading text-3xl font-semibold text-balance wrap-anywhere outline-none sm:text-4xl">{title}</h1>
        {description ? <p className="max-w-2xl wrap-anywhere text-muted-foreground">{description}</p> : null}
        {note}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
  if (!back) return header;
  return (
    <div>
      <AppLink href={back.href} className="mb-2 flex min-h-6 w-fit items-center gap-1 text-sm font-medium text-link hover:underline hover:underline-offset-4">
        <ArrowLeft className="size-4 shrink-0" aria-hidden="true" /> {back.text}
      </AppLink>
      {header}
    </div>
  );
}
