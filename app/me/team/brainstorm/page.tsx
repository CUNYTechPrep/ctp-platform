import { redirect } from "next/navigation";

import { planned } from "../plan/old-address";

export const dynamic = "force-dynamic";

/** The board is a part of the team's Planning tab now. That page decides who may open it. */
export default async function OldBoardPage({ searchParams }: { searchParams: Promise<{ team?: string | string[]; sprint?: string | string[] }> }) {
  redirect(await planned("/work", searchParams));
}
