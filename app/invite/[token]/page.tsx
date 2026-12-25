import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { withAuth } from "@/lib/auth/runtime";
import { emailForInvitationToken } from "@/lib/invitations/link";

import { InviteView } from "./invite-view";

export const metadata: Metadata = {
  title: "Your invitation | CTP Spring Platform",
};

export const dynamic = "force-dynamic";

// The page behind the link in an invitation email. Opening it changes nothing.
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const email = await withAuth((_auth, db, { config }) => emailForInvitationToken(db, config.secret, token, new Date()));
  if (!email) redirect("/sign-in?error=invitation_ended");
  return <InviteView email={email} token={token} />;
}
