import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Badges are part of the advancement page now. Links from before still work. */
export default function OldBadgesPage() {
  redirect("/me/advancement");
}
