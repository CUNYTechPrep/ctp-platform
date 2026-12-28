import { HeartHandshake } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { SprintKudos } from "@/lib/badges/evidence";
import { weeksInWords } from "@/lib/team-badges/board";

/** Asks for the one kudos of a sprint, next to the homework. It opens the weekly entry, where they give it. */
export function KudosCard({ sprint: { sprint, weeks }, entry }: { sprint: Pick<SprintKudos, "sprint" | "weeks">; /** The address of the entry that's open now. */ entry: string }) {
  return (
    <section aria-labelledby="kudos-card" className="mb-10 grid max-w-3xl gap-3 rounded-xl border border-border bg-card p-5 text-card-foreground sm:p-6">
      <h2 id="kudos-card" className="flex items-center gap-2 font-heading text-xl font-semibold">
        <HeartHandshake className="size-5 shrink-0 text-primary" aria-hidden="true" />
        Who helped you in Sprint {sprint}?
      </h2>
      <p>You give one kudos a sprint, and {weeksInWords(weeks)} {weeks.length === 1 ? "is" : "are"} still without one. It&apos;s for explaining something or working on it side by side, not for passing code around.</p>
      <p className="text-sm text-muted-foreground">It goes in your self-advocacy entry. A fellow you pick from the list reads it too.</p>
      <Button asChild variant="outline" className="w-fit">
        <Link href={`${entry}#kudos`}>Give kudos</Link>
      </Button>
    </section>
  );
}
