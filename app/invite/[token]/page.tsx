import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// Invitations from before December 27, 2026 have their link in this form. It can go once those have ended.
export default async function OldInvitePage({ params }: { params: Promise<{ token: string }> }) {
  redirect(`/invite?link=${encodeURIComponent((await params).token)}`);
}
