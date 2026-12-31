import { SwitchLink } from "@/components/ctp/switch-link";
import { KEEPS_WORK } from "@/lib/homework/ask-before-leaving";
import { cn } from "@/lib/utils";

/** A few links to choose from, with the one that's open now. */
export function Choice({ label, of, keepsWork = false }: { label: string; /** What someone typed on the page stays, so it doesn't ask before it changes. */ keepsWork?: boolean; of: { href: string; text: string; here: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {of.map(({ href, text, here }) => <SwitchLink key={href} href={href} {...(keepsWork && KEEPS_WORK)} aria-current={here ? "page" : undefined} className={cn("rounded-full border border-border px-3 py-1 text-sm hover:bg-accent hover:text-accent-foreground", here && "border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground")}>{text}</SwitchLink>)}
    </nav>
  );
}
