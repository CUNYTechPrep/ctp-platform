import type { Metadata } from "next";

import { openClass } from "../open-class";
import { ClassView } from "./class-view";

export const metadata: Metadata = { title: "Attendance of a class | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  const sheet = await openClass((await params).id);
  return <ClassView key={sheet.id} sheet={sheet} />;
}
