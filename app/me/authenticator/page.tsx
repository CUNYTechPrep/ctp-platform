import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { encode } from "uqr";

import { codeStep } from "@/lib/auth/authenticator";
import { canUseBoth } from "@/lib/auth/policy";
import { DASHBOARD, signInHref } from "@/lib/auth/redirect";
import { withAuth } from "@/lib/auth/runtime";
import { requireUser } from "@/lib/auth/session";

import { AuthenticatorView } from "./authenticator-view";

export const metadata: Metadata = { title: "Your authenticator app | CTP Engineering Platform", robots: { index: false } };

export const dynamic = "force-dynamic";

/** For someone who can sign in with GitHub and with email links. They connect the app here, and links work after that. */
export default async function AuthenticatorPage() {
  const { id: sessionId, user } = await requireUser("/me/authenticator");
  if (!canUseBoth(user.roles)) redirect(DASHBOARD);
  const step = await withAuth((_auth, db, { config }) => codeStep(db, config.secret, { sessionId, userId: user.id, email: user.email }));
  if (step.kind === "ended") redirect(signInHref("/me/authenticator"));
  return <AuthenticatorView email={user.email} connect={step.kind === "connect" ? { squares: encode(step.address, { border: 4 }).data, setUpLink: step.address, setUpKey: step.key, startedBefore: step.startedBefore } : null} />;
}
