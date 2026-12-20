import type { Metadata } from "next";
import { Mail } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";

export const metadata: Metadata = {
  title: "Sign in | CTP Spring Platform",
};

// Placeholder: the auth step replaces this page with GitHub and magic-link sign-in.
export default function SignInPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Sign in" description="Fellows and staff sign in with GitHub. Partners and guests use a magic link." />
      <EmptyState
        icon={<Mail aria-hidden="true" />}
        title="Sign-in is not set up yet"
        body="GitHub and magic-link sign-in arrive in the auth step."
      />
    </div>
  );
}
