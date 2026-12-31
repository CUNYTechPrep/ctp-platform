import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Badges are one of the advancement pages now. Links from before still work. */
export default function OldBadgesPage() {
  redirect("/me/advancement/badges");
}
