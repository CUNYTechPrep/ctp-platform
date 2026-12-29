import Link from "next/link";
import { Mail } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";
import { signInHref } from "@/lib/auth/redirect";

export type CheckEmailViewProps = {
  /** Same-origin path the person returns to after signing in. */
  next: string;
};

// The check-email page's content. The page reads the next path from the URL; this
// component lays it out (also used in Storybook, where an async page cannot render).
export function CheckEmailView({ next }: CheckEmailViewProps) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Check your email" description="Open the sign-in link on this device, then press Finish signing in. Have your phone with you: you also type a code from an authenticator app." />
      <EmptyState
        icon={<Mail aria-hidden="true" />}
        title="If you were invited, your link is on its way"
        body="The link works once and expires in 15 minutes. If it does not arrive, check your spam folder. Then go back and make sure you use the address CTP staff invited, or ask them to invite you."
        action={
          <Button asChild variant="outline">
            <Link href={signInHref(next)}>Back to sign in</Link>
          </Button>
        }
      />
    </div>
  );
}
