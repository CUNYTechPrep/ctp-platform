import type { ReactNode } from "react";

import { PageHeader, type BackTo } from "@/components/ctp/page-header";
import { PageTabs } from "@/components/ctp/page-tabs";
import type { NavLink } from "@/lib/nav/links";

type Props = {
  /** What the pages have in common, to name the row of them. */
  label: string;
  /** Only what whoever looks may open. Each page checks that itself, because this is only the way there. */
  pages: readonly NavLink[];
  /** The url of this page among them. */
  current: string;
  /** The page these belong under, above the title. */
  back?: BackTo;
  title: string;
  description?: string;
  /** A small line under the title, like who sees the page. */
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
};

/** A few pages that belong together, which share one entry of the menu: a row with all of them, and the page under it. With one page there's no row. */
export function PagesFrame({ label, pages, current, back, title, description, note, actions, children }: Props) {
  return (
    <div>
      <PageTabs label={label} pages={pages} current={current} />
      <PageHeader back={back} title={title} description={description} note={note} actions={actions} />
      {children}
    </div>
  );
}
