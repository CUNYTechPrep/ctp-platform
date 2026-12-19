import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getSession } from "@/lib/auth/session";
import { signInErrorMessage } from "@/lib/auth/messages";
import { safeNextPath } from "@/lib/auth/redirect";

import { SignInView } from "./sign-in-view";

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

  return <SignInView next={next} errorMessage={errorMessage} />;
}
