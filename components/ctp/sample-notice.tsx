import { Drama } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { SAMPLE_PAGE, SAMPLE_SIGN_IN } from "@/lib/staging/samples";

/** On every page of a made-up person on staging. On a page to show in class it only says that everything is made up. A plain form, so the way back works before the page's code has loaded. */
export function SampleNotice({ name }: { /** Null when that person can't sign in anymore. */ name: string | null }) {
  return (
    <div role="region" aria-label="Made-up person" className="border-b border-border bg-accent text-accent-foreground">
      <div className="container mx-auto flex flex-wrap items-center gap-3 px-4 py-2 text-sm sm:px-6 lg:px-8">
        <Drama className="hidden size-4 shrink-0 sm:block" aria-hidden="true" />
        <p><span className="group-has-data-plain-screen/screen:hidden">{name ? `You're ${name}, a made-up person.` : "This made-up person isn't signed in anymore."} </span>Everyone and everything here is made up.</p>
        <div className="contents group-has-data-plain-screen/screen:hidden">
          {name && <Button asChild size="sm" variant="outline" className="text-foreground"><Link href={SAMPLE_PAGE}>Be someone else</Link></Button>}
          <form method="post" action={SAMPLE_SIGN_IN}>
            <input type="hidden" name="email" value="" />
            <Button type="submit" size="sm" variant="outline" className="text-foreground">Be yourself again</Button>
          </form>
        </div>
      </div>
    </div>
  );
}
