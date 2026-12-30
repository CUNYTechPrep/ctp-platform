import { Mail } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";

// The invitation page's content (also used in Storybook, where an async page cannot render).
export function InviteView({ email, token }: { email: string; token: string }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Welcome to CTP" description="CUNY Tech Prep staff invited you to the Engineering Platform." />
      <EmptyState
        icon={<Mail aria-hidden="true" />}
        title="Your account is ready"
        className="wrap-anywhere"
        body={
          <>
            This invitation is for {email}. After this first time, you sign in with that email address.
            <span className="mt-3 block">You need your phone and about 5 minutes. You connect an authenticator app, a free app that shows a code.</span>
          </>
        }
        action={
          <form method="post" action="/api/invite">
            <input type="hidden" name="token" value={token} />
            <Button type="submit">Sign in</Button>
          </form>
        }
      />
    </div>
  );
}
