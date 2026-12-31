import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** For old links. The keys are a part of the page about their AI. */
export default async function OldKeysPage() {
  await requireUser("/me/keys");
  redirect("/me/ai#own-keys");
}
