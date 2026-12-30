import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { encode } from "uqr";

import { codeStep } from "@/lib/auth/authenticator";
import { AFTER_SIGN_IN, safeNextPath, signInHref, timeOverHref } from "@/lib/auth/redirect";
import { withAuth } from "@/lib/auth/runtime";
import { getSession, loadWaiting, signInEnded } from "@/lib/auth/session";
import { untilWords } from "@/lib/auth/typed-code";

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
    const now = new Date();
    const waiting = await loadWaiting(db, config.secret, requestHeaders, now);
    if (!waiting) return { ended: await signInEnded(db, config.secret, requestHeaders, now) };
    return { email: waiting.email, time: { until: untilWords(waiting.endsAt), msLeft: waiting.endsAt.getTime() - now.getTime() }, step: await codeStep(db, config.secret, waiting, now) };
  });
  if ("ended" in found) redirect(found.ended ? timeOverHref(next) : signInHref(next));
  const { email, time, step } = found;
  if (step.kind === "ended") redirect(signInHref(next));
  const connect = step.kind === "connect" ? { squares: encode(step.address, { border: 4 }).data, setUpLink: step.address, setUpKey: step.key, startedBefore: step.startedBefore } : null;
  return <CodeView next={next} email={email} time={time} connect={connect} locked={step.kind === "code" ? step.locked : undefined} />;
}
