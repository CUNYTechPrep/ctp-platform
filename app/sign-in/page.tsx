import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/ctp/page-header";
import { getSession } from "@/lib/auth/session";
import { signInErrorMessage } from "@/lib/auth/messages";
import { safeNextPath } from "@/lib/auth/redirect";

import { SignInOptions } from "./sign-in-options";

export const metadata: Metadata = {
  title: "Sign in | CTP Spring Platform",
};

export const dynamic = "force-dynamic";

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; error?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(first(params.next), "/");

  const session = await getSession();
  if (session) redirect(next);

  const errorMessage = signInErrorMessage(first(params.error));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Sign in"
        description="Choose the option that matches your role. Your role decides which option works for you."
      />
      <SignInOptions next={next} errorMessage={errorMessage} />
    </div>
  );
}
