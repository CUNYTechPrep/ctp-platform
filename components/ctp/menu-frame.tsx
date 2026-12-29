import type { ReactNode } from "react";

import { PageHeader, type BackTo } from "@/components/ctp/page-header";
import { SideMenu, type MenuLink, type MenuPart } from "@/components/ctp/side-menu";

type Props = {
  /** What the pages have in common, over the menu and to name it. */
  label: string;
  /** What the folded menu says on a phone. */
  folded: string;
  /** Only what whoever looks may open. Each page checks that itself, because this is only the menu. */
  pages: readonly MenuLink[];
  /** The url of this page in the menu. */
  current: string;
  /** More links under it, like the pages of something that goes with it. */
  more?: readonly MenuPart[];
  /** The page these belong under, above the title. */
  back?: BackTo;
  title: string;
  description?: string;
  /** A small line under the title, like who sees the page. */
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
};

/** A few pages that belong together: the menu on the left, folded up above the page on a phone, and the page beside it. With one page there's no menu. */
export function MenuFrame({ label, folded, pages, current, more = [], back, title, description, note, actions, children }: Props) {
  const page = (
    <>
      <PageHeader back={back} title={title} description={description} note={note} actions={actions} />
      {children}
    </>
  );
  if (pages.length + more.flatMap((part) => part.pages).length < 2) return <div>{page}</div>;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <SideMenu label={label} folded={folded} menu={[{ name: label, pages }, ...more]} current={current} />
      </div>
      <div className="min-w-0">{page}</div>
    </div>
  );
}
