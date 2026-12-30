import type { ReactNode, Ref } from "react";

import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  note,
  actions,
  className,
  titleRef,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** A small line under it, like who sees the page. */
  note?: ReactNode;
  actions?: ReactNode;
  className?: string;
  /** To move the focus to the title, when a step replaces the one before it on the same page. */
  titleRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <header className={cn("flex flex-col gap-4 pb-6 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="flex min-w-0 flex-col gap-2">
        <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="font-heading text-3xl font-semibold text-balance wrap-anywhere outline-none sm:text-4xl">{title}</h1>
        {description ? <p className="max-w-2xl wrap-anywhere text-muted-foreground">{description}</p> : null}
        {note}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
