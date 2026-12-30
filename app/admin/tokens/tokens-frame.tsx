import type { ReactNode } from "react";

import { PagesFrame } from "@/components/ctp/pages-frame";
import { aiPagesFor, type AI_PAGES } from "@/lib/nav/ai-pages";
import type { Who } from "@/lib/permissions";

export type TokensPath = (typeof AI_PAGES)[number]["url"];

type Props = { /** They only get the way to what they may open. */ who: Who & { ownsBackend?: boolean }; current: TokensPath; title: string; description: string; children: ReactNode };

/** One of the pages about AI, with the way to the others. */
export function TokensFrame({ who, current, title, description, children }: Props) {
  return (
    <PagesFrame
      label="AI"
      pages={aiPagesFor(who)}
      current={current}
      title={title}
      description={description}
    >
      {children}
    </PagesFrame>
  );
}
