import type { Metadata } from "next";

import { openBoard, type BoardSearch } from "../open-board";
import { RecapView } from "./recap-view";

export const metadata: Metadata = { title: "Sprint recap | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function RecapPage({ searchParams }: { searchParams: BoardSearch }) {
  const { data } = await openBoard(searchParams);
  return <RecapView board={data.board} />;
}
