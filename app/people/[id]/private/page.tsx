import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** The homework and the AI help are on the fellow's one page now, which decides who may open it. */
export default async function OldPrivatePage({ params }: { params: Promise<{ id: string }> }) {
  const to = `/fellows/${encodeURIComponent((await params).id)}`;
  await requireUser(to);
  redirect(to);
}
