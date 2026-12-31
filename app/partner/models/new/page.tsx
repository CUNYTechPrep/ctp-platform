import type { Metadata } from "next";

import { UnderBar } from "../../trouble";
import { NewBackendView } from "../models-view";
import { openModels } from "../open-models";

export const metadata: Metadata = { title: "Connect an AI key | Your models | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function NewBackendPage() {
  return <NewBackendView page={await openModels("/partner/models/new")} over={<UnderBar />} />;
}
