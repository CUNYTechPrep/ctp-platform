import type { Metadata } from "next";

import { ModelsView } from "./models-view";
import { openModels } from "./open-models";

export const metadata: Metadata = { title: "Your models | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PartnerModelsPage() {
  return <ModelsView page={await openModels("/partner/models")} />;
}
