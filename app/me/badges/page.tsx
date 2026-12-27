import type { Metadata } from "next";

import { DashboardFrame } from "../dashboard-frame";
import { openPage } from "../open-page";
import { OwnBadges } from "./own-badges";

export const metadata: Metadata = { title: "Badges | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnBadgesPage() {
  const { data, frame } = await openPage("/me/badges", async (_db, { badges }) => badges);
  return (
    <DashboardFrame {...frame}>
      <OwnBadges badges={data} />
    </DashboardFrame>
  );
}
