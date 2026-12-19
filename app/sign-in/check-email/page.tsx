import type { Metadata } from "next";
import Link from "next/link";
import { Mail } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Check your email | CTP Spring Platform",
};

export default function CheckEmailPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Check your email" description="Open the sign-in link on this device." />
      <EmptyState
        icon={<Mail aria-hidden="true" />}
        title="Your sign-in link is on its way"
        body="The link works once and expires in 15 minutes. If it does not arrive, check your spam folder, then go back and request a new one."
        action={
          <Button asChild variant="outline">
            <Link href="/sign-in">Back to sign in</Link>
          </Button>
        }
      />
    </div>
  );
}
