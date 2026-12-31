import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { UnderBar } from "../../trouble";
import { BackendView, NotNow } from "../models-view";
import { openModels, openMonths } from "../open-models";

export const metadata: Metadata = { title: "Your models | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// One of somebody else's is a 404, the same as one that doesn't exist.
export default async function BackendPage({ params }: { params: Promise<{ short: string }> }) {
  const { short } = await params;
  const page = await openModels(`/partner/models/${encodeURIComponent(short)}`);
  if (page.state !== "ok") return <NotNow state={page.state} over={<UnderBar />} />;
  const backend = page.backends.find((one) => one.short === short);
  if (!backend) notFound();
  return <BackendView backend={backend} ready={page.ready} months={await openMonths(backend.short)} over={<UnderBar />} />;
}
