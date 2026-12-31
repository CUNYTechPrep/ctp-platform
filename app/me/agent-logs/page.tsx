import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** For old links. The logs are a part of the page about their AI. */
export default async function OldLogsPage() {
  await requireUser("/me/agent-logs");
  redirect("/me/ai#agent-logs");
}
