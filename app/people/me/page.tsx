import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";
import { OWN_PROFILE } from "@/lib/auth/redirect";

export const dynamic = "force-dynamic";

// For links that are the same for everyone, as in the help pages. It sends each person
// on to their own profile.
export default async function OwnProfilePage() {
  const { profile } = await requireUser(OWN_PROFILE);
  redirect(`/people/${profile.publicId}`);
}
