"use client";

import Link from "next/link";
import { Mail } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";
import { linkEmail } from "@/lib/auth/link-email";
import { signInHref } from "@/lib/auth/redirect";

export type CheckEmailViewProps = {
  /** Same-origin path the person returns to after signing in. */
  next: string;
  /** Where the link goes. Null after a reload, when nobody knows anymore. */
  email?: string | null;
};

// The check-email page's content. The page reads the next path from the URL; this
// component lays it out (also used in Storybook, where an async page cannot render).
export function CheckEmailView({ next, email = linkEmail() }: CheckEmailViewProps) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Check your email" description="Open the sign-in link on this device, then press Continue. Have your phone with you: you also type a code from an authenticator app." />
      <EmptyState
        icon={<Mail aria-hidden="true" />}
        title={email ? `If ${email} was invited, your link is on its way` : "If you were invited, your link is on its way"}
        body="The link works once and expires in 15 minutes. If it does not arrive, check your spam folder. Then check that this is the address CTP staff invited, and send it again. Or ask them to invite you."
        action={
          <Button asChild variant="outline">
            <Link href={signInHref(next)}>Send it again, or change the address</Link>
          </Button>
        }
      />
    </div>
  );
}
