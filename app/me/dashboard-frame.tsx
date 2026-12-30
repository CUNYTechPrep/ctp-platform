import type { ReactNode } from "react";

import { PagesFrame } from "@/components/ctp/pages-frame";
import type { BackTo } from "@/components/ctp/page-header";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { READING } from "@/components/advancement/card";
import type { DashboardPages, DashboardPath } from "@/lib/dashboard/pages";
import { cn } from "@/lib/utils";

export type DashboardFrameProps = { /** The ones they have. */ pages: DashboardPages; current: DashboardPath; /** For a page that isn't in the menu itself. */ back?: BackTo; /** For a page with a title of its own. */ title?: string; description?: string; actions?: ReactNode; /** Who sees what's on it, when that's more than only them. Null when the page says it itself. */ who?: ReactNode; /** For tables that need the width. Everything else stops where it's still easy to read. */ wide?: boolean };

/** These share one entry of the menu. */
const AI: readonly DashboardPath[] = ["/me/ai-help", "/me/keys", "/me/agent-logs"];

/** Everything that's private to the person who's signed in, a page for each part. What others see of them is on their profile. */
export function DashboardFrame({ pages, current, back, title = current === "/me" ? "Your dashboard" : AI.includes(current) ? "Your AI" : pages.find(({ url }) => url === current)?.title ?? "Your dashboard", description, actions, who, wide = false, children }: DashboardFrameProps & { children: ReactNode }) {
  return (
    <PagesFrame
      label="Your AI"
      pages={AI.includes(current) ? pages.filter(({ url }) => AI.includes(url)) : []}
      current={current}
      back={back}
      title={title}
      description={description}
      note={who !== null && <WhoSeesIt quiet open={who !== undefined}>{who ?? "Only you can open this page. What other people see about you is on your profile."}</WhoSeesIt>}
      actions={actions}
    >
      <div className={cn("flex flex-col gap-8", !wide && READING)}>{children}</div>
    </PagesFrame>
  );
}
