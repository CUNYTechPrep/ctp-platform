"use client";

import { Check, ChevronDown } from "lucide-react";

import { AppLink } from "@/components/ctp/app-link";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type BarOption = { /** "Sprint 2" */ text: string; /** "Mar 5 to Mar 19" */ detail?: string; /** "Now", "Finished" */ end?: string; href: string };

/**
 * Which one the page is about, like a sprint, in the `facts` of a PageHeader. Every one has an address of its own, so it can be sent to someone, and Back works.
 * With one there's nothing to pick, so it's only its name.
 */
export function BarPick({ label, options, current }: { /** What they are, like "Sprint". Only a screen reader gets it. */ label: string; options: readonly BarOption[]; /** The `href` of the one that's shown. */ current: string }) {
  const shown = options.find(({ href }) => href === current);
  if (!shown) return null;
  if (options.length === 1) return <span className="text-base font-semibold text-foreground">{shown.text}</span>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* The one light thing in the bar next to the title, so it's clear that it can change. */}
        <Button className="bg-foreground text-base text-background hover:bg-foreground/90">
          <span className="sr-only">{label}: </span>
          {shown.text}
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" aria-label={label} className="w-100 max-w-(--radix-dropdown-menu-content-available-width) rounded-xl p-2">
        {options.map(({ text, detail, end, href }) => {
          const here = href === current;
          return (
            <DropdownMenuItem key={href} asChild className={cn("min-h-12 cursor-pointer gap-2.5 rounded-md px-3.5 text-base", here && "bg-primary/8")}>
              <AppLink href={href} aria-current={here ? "page" : undefined}>
                <span aria-hidden="true" className="w-4.5 shrink-0">{here && <Check className="size-4.5 text-primary" strokeWidth={3} />}</span>
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5">
                  <span className="font-semibold">{text}</span>
                  {detail && <span className="text-sm"> {detail}</span>}
                </span>
                {end && <span className="shrink-0 text-sm"> {end}</span>}
              </AppLink>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
