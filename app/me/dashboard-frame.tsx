import type { ReactNode } from "react";

import { PageHeader, type BackTo } from "@/components/ctp/page-header";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { READING } from "@/components/advancement/card";
import type { DashboardPages, DashboardPath } from "@/lib/dashboard/pages";
import { cn } from "@/lib/utils";

export type DashboardFrameProps = { /** The ones they have. */ pages: DashboardPages; current: DashboardPath; /** For a page that isn't in the menu itself. */ back?: BackTo; /** For a page with a title of its own. */ title?: string; description?: string; actions?: ReactNode; /** The row of pages that it's one of. */ tabs?: ReactNode; /** Who sees what's on it, when that's more than only them. Null when the page says it itself. */ who?: ReactNode; /** In place of the usual bar, for a dashboard that starts with something of its own. It gets the line that says who sees the page. */ bar?: (who: ReactNode) => ReactNode; /** For tables that need the width. Everything else stops where it's still easy to read. */ wide?: boolean };

/** Everything that's private to the person who's signed in, a page for each part. What others see of them is on their profile. */
export function DashboardFrame({ pages, current, back, title = current === "/me" ? "Your dashboard" : pages.find(({ url }) => url === current)?.title ?? "Your dashboard", description, actions, tabs, who, bar, wide = false, children }: DashboardFrameProps & { children: ReactNode }) {
  const seen = who !== null && <WhoSeesIt quiet open={who !== undefined}>{who ?? "Only you can open this page. What other people see about you is on your profile."}</WhoSeesIt>;
  return (
    <div>
      {bar ? bar(seen) : <PageHeader
        back={back}
        title={title}
        description={description}
        note={seen}
        actions={actions}
      />}
      {tabs}
      <div className={cn("flex flex-col gap-8", !wide && READING)}>{children}</div>
    </div>
  );
}
