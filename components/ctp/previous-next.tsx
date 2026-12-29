import { AppLink } from "@/components/ctp/app-link";
import { Button } from "@/components/ui/button";

type Neighbor = { href: string; name: string } | null;

function Step({ word, rel, to }: { word: string; rel: "prev" | "next"; to: NonNullable<Neighbor> }) {
  return (
    <Button asChild variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal">
      <AppLink href={to.href} rel={rel}>
        <span className="min-w-0 break-words">
          {word}: {to.name}
        </span>
      </AppLink>
    </Button>
  );
}

/** The one before and the one after, by name. Nothing when there's neither. */
export function PreviousNext({ label, previous, next }: { /** Which list it goes through. With two on a page, each needs its own. */ label: string; previous: Neighbor; next: Neighbor }) {
  if (!previous && !next) return null;
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-3">
      {previous ? <Step word="Previous" rel="prev" to={previous} /> : <span />}
      {next && <Step word="Next" rel="next" to={next} />}
    </nav>
  );
}
