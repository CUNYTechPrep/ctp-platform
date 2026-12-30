import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** For old links. It's a part of the page about their AI. */
export default async function OldHelpPage() {
  await requireUser("/me/ai-help");
  redirect("/me/ai#ai-help");
}
