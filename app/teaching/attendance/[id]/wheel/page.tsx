import type { Metadata } from "next";

import { firstNames, yetToTakePart } from "@/lib/attendance/marks";

import { openClass } from "../../open-class";
import { WheelView } from "./wheel-view";

export const metadata: Metadata = { title: "Who's next | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** A screen to share, so it gets first names and nothing else about anyone. */
export default async function WheelPage({ params }: { params: Promise<{ id: string }> }) {
  const sheet = await openClass((await params).id, "/wheel");
  const on = new Set(yetToTakePart(sheet.people).map(({ userId }) => userId));
  // From everyone in the class, so nobody has the name of someone who isn't on the wheel.
  const people = firstNames(sheet.people).filter(({ userId }) => on.has(userId));
  return <WheelView key={sheet.id} classId={sheet.id} week={sheet.week} people={people.sort((a, b) => a.name.localeCompare(b.name))} />;
}
