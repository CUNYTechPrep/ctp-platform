import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { readTurnstile } from "@/lib/auth/config";
import { localSignInOn } from "@/lib/auth/local-sign-in";
import { getSession } from "@/lib/auth/session";
import { signInErrorMessage } from "@/lib/auth/messages";
import { AFTER_SIGN_IN, safeNextPath } from "@/lib/auth/redirect";
import { SAMPLE_PEOPLE } from "@/lib/auth/sample-people";
import { readRuntimeEnv } from "@/lib/env";

import { SignInView } from "./sign-in-view";

export const metadata: Metadata = {
  title: "Sign in | CTP Engineering Platform",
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
  const next = safeNextPath(first(params.next), AFTER_SIGN_IN);

  const session = await getSession();
  if (session) redirect(next);

  const errorMessage = signInErrorMessage(first(params.error));

  const env = await readRuntimeEnv();
  const samples = localSignInOn(env) ? SAMPLE_PEOPLE : undefined;

  return <SignInView next={next} errorMessage={errorMessage} samples={samples} turnstileSiteKey={readTurnstile(env)?.siteKey} />;
}
