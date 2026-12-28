import type { Metadata } from "next";

import { BoardView } from "./board-view";
import { openBoard, type BoardSearch } from "./open-board";

export const metadata: Metadata = { title: "All teams | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function AllTeamsPage({ searchParams }: { searchParams: BoardSearch }) {
  const { data, frame } = await openBoard(searchParams);
  return <BoardView frame={frame} {...data} />;
}
