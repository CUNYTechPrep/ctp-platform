import type { Metadata } from "next";
import Link from "next/link";
import { Mail } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";
import { safeNextPath } from "@/lib/auth/redirect";
import { signInHref } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Check your email | CTP Spring Platform",
};

export const dynamic = "force-dynamic";

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export default async function CheckEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(first(params.next), "/");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Check your email" description="Open the sign-in link on this device." />
      <EmptyState
        icon={<Mail aria-hidden="true" />}
        title="Your sign-in link is on its way"
        body="The link works once and expires in 15 minutes. If it does not arrive, check your spam folder, then go back and request a new one."
        action={
          <Button asChild variant="outline">
            <Link href={signInHref(next)}>Back to sign in</Link>
          </Button>
        }
      />
    </div>
  );
}
