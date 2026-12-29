import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { encode } from "uqr";

import { codeStep } from "@/lib/auth/authenticator";
import { AFTER_SIGN_IN, safeNextPath, signInHref } from "@/lib/auth/redirect";
import { withAuth } from "@/lib/auth/runtime";
import { getSession, loadWaiting } from "@/lib/auth/session";

import { CodeView } from "./code-view";

export const metadata: Metadata = {
  title: "Type your code | CTP Engineering Platform",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

/** After an email link: connect an authenticator app the first time, and type a code from it every time. */
export default async function CodePage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next: asked } = await searchParams;
  const next = safeNextPath(Array.isArray(asked) ? asked[0] : asked, AFTER_SIGN_IN);
  if (await getSession()) redirect(next);
  const requestHeaders = await headers();
  const found = await withAuth(async (_auth, db, { config }) => {
    const waiting = await loadWaiting(db, config.secret, requestHeaders);
    return waiting && { email: waiting.email, step: await codeStep(db, config.secret, waiting) };
  });
  if (!found) redirect(signInHref(next));
  const { email, step } = found;
  return <CodeView next={next} email={email} connect={step.kind === "connect" ? { squares: encode(step.address, { border: 4 }).data, setUpLink: step.address, setUpKey: step.key } : null} />;
}
