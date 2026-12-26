import type { Metadata } from "next";

import { OWN_PROFILE, safeNextPath } from "@/lib/auth/redirect";

import { CheckEmailView } from "./check-email-view";

export const metadata: Metadata = {
  title: "Check your email | CTP Engineering Platform",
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
  const next = safeNextPath(first(params.next), OWN_PROFILE);

  return <CheckEmailView next={next} />;
}
