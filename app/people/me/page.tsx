import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";
import { OWN_PROFILE } from "@/lib/auth/redirect";

export const dynamic = "force-dynamic";

// Where signing in ends. The address of a profile isn't known before that, so this
// sends each person on to their own.
export default async function OwnProfilePage() {
  const { profile } = await requireUser(OWN_PROFILE);
  redirect(`/people/${profile.publicId}`);
}
