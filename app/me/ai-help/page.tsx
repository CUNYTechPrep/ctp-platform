import type { Metadata } from "next";

import { PartnerNotice } from "@/components/ctp/partner-notice";
import { HelpUseSection } from "@/components/homework/help-use";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { loadHelpUse } from "@/lib/ai/help-use";
import { loadPartnerNotice } from "@/lib/ai/partner-account";
import { getBackends } from "@/lib/ai/router-backends";

import { DashboardFrame } from "../dashboard-frame";
import { openPage } from "../open-page";

export const metadata: Metadata = { title: "AI help | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnHelpPage() {
  const { data, frame, now } = await openPage("/me/ai-help", async (db, { reader, userId, now }) => {
    const [use, partnerNotice] = await Promise.all([loadHelpUse(db, reader, userId, now, getCodeUse), loadPartnerNotice(db, userId, getBackends, now)]);
    return { use, partnerNotice };
  });
  return (
    <DashboardFrame {...frame}>
      {data.partnerNotice && <PartnerNotice {...data.partnerNotice} />}
      {data.use && <HelpUseSection use={data.use} now={now} />}
    </DashboardFrame>
  );
}
