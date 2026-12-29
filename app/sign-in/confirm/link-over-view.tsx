import Link from "next/link";

import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";

/** A sign-in link that was used or is too old, so nobody presses a button that can't work. */
export function LinkOverView({ signIn }: { signIn: string }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="This link doesn't work anymore" description="A sign-in link works once, for 15 minutes. This one was used already or is too old." />
      <Button asChild size="lg" className="w-fit">
        <Link href={signIn}>Get a new link</Link>
      </Button>
    </div>
  );
}
