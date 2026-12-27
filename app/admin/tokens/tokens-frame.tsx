import Link from "next/link";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { SideMenu } from "@/components/ctp/side-menu";
import { Button } from "@/components/ui/button";
import { can, type Permission, type Who } from "@/lib/permissions";

/** Every page about tokens, and what someone needs for it. Each page checks that itself. This is only for the menu. */
export const TOKENS_PAGES = [
  { url: "/admin/tokens", title: "Overview", needs: "tokens.view" },
  { url: "/admin/tokens/usage", title: "Usage", needs: "tokens.view" },
  { url: "/admin/tokens/keys", title: "Keys", needs: "tokens.view" },
  { url: "/admin/tokens/limits", title: "Limits", needs: "router.limits" },
  { url: "/admin/tokens/backends", title: "Model backends", needs: "router.accounts" },
  { url: "/admin/tokens/billing", title: "Billing", needs: "billing.view" },
  { url: "/admin/tokens/homework", title: "Homework AI", needs: "tokens.view" },
] as const satisfies { url: string; title: string; needs: Permission }[];
export type TokensPath = (typeof TOKENS_PAGES)[number]["url"];

/** An owner on staff can open the backends page too, without the permission for all of them. */
const inMenu = (who: Props["who"], { url, needs }: (typeof TOKENS_PAGES)[number]) => can(who, needs) || (url === "/admin/tokens/backends" && who.ownsBackend === true);
type Props = { /** The menu only has what they may open. */ who: Who & { ownsBackend?: boolean }; current: TokensPath; title: string; description: string; children: ReactNode };

/** The menu on the left, folded up above the page on a phone, and the page beside it. */
export function TokensFrame({ who, current, title, description, children }: Props) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <SideMenu label="Tokens" folded="All tokens pages" menu={[{ name: "Tokens", pages: TOKENS_PAGES.filter((page) => inMenu(who, page)) }]} current={current} />
      </div>
      <div className="min-w-0">
        <PageHeader
          title={title}
          description={description}
          actions={
            <Button asChild variant="outline">
              <Link href="/admin">Back to admin</Link>
            </Button>
          }
        />
        {children}
      </div>
    </div>
  );
}
