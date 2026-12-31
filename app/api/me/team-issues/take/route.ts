import { makeTake } from "@/lib/brainstorm/publish";
import { takeSchema } from "@/lib/brainstorm/shared";

import { answer } from "../answer";

export const dynamic = "force-dynamic";

// POST /api/me/team-issues/take: what would change on an issue that no team has, when their team takes it. Nothing is sent. The press is PUT /api/me/team-issues.
export async function POST(request: Request) {
  return answer(request, takeSchema, (db, publisher, who, body) => makeTake(db, publisher, who.userId, body, new Date()));
}
