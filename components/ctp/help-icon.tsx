import { CircleHelp } from "lucide-react";

import { HELP_FOR, type HelpWith } from "@/lib/docs/help-for";
import { cn } from "@/lib/utils";

/** The part of the help about the action next to it. It opens in a new tab, so nothing they typed is lost. The page has to make sense without it. */
export const HelpIcon = ({ about, className }: { about: HelpWith; className?: string }) => (
  <a href={`/docs/${HELP_FOR[about]}`} target="_blank" rel="noreferrer" title={`Help with ${about}`} className={cn("inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50 sm:size-9", className)}>
    <CircleHelp className="size-5" aria-hidden="true" />
    <span className="sr-only">Help with {about}, opens in a new tab</span>
  </a>
);
