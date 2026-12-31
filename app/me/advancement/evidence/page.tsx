import type { Metadata } from "next";

import { loadOwnEvidence } from "@/lib/badges/own";

import { openAdvancement } from "../open";
import { EvidenceView } from "./evidence-view";

export const metadata: Metadata = { title: "Evidence | Your advancement | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnEvidencePage() {
  const { own, frame } = await openAdvancement("/me/advancement/evidence", loadOwnEvidence);
  return <EvidenceView frame={frame} own={own} />;
}
