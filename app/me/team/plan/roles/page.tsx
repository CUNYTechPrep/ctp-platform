import { redirect } from "next/navigation";

import { planned } from "../old-address";

export const dynamic = "force-dynamic";

/** It's a part of the team's Planning tab now. */
export default async function OldPlanRolesPage({ searchParams }: { searchParams: Promise<{ team?: string | string[]; sprint?: string | string[] }> }) {
  redirect(await planned("/roles", searchParams));
}
