import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** They're on the team's own page now, which decides who may open it. */
export default async function OldNotesOfATeamPage({ params }: { params: Promise<{ team: string }> }) {
  const path = `/me/teams/work/${encodeURIComponent((await params).team)}`;
  await requireUser(path);
  redirect(`${path}?notes=open`);
}
