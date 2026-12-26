import Link from "next/link";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { SideMenu } from "@/components/ctp/side-menu";
import { Button } from "@/components/ui/button";

/** Every page about tokens. Each page checks for itself who may open it, so this is only the way there. */
export const TOKENS_PAGES = [
  { url: "/admin/tokens", title: "Overview" },
  { url: "/admin/tokens/usage", title: "Usage" },
  { url: "/admin/tokens/keys", title: "Keys" },
  { url: "/admin/tokens/limits", title: "Limits" },
  { url: "/admin/tokens/backends", title: "Model accounts" },
  { url: "/admin/tokens/homework", title: "Homework AI" },
] as const;
export type TokensPath = (typeof TOKENS_PAGES)[number]["url"];

/** The menu on the left, folded up above the page on a phone, and the page beside it. */
export function TokensFrame({ current, title, description, children }: { current: TokensPath; title: string; description: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <SideMenu label="Tokens" folded="All tokens pages" menu={[{ name: "Tokens", pages: TOKENS_PAGES }]} current={current} />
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
