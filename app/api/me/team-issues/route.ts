import { newIssueSchema } from "@/lib/brainstorm/new-issue";
import { makeIssue, runPublish } from "@/lib/brainstorm/publish";
import { pressSchema } from "@/lib/brainstorm/shapes";

import { answer } from "./answer";

export const dynamic = "force-dynamic";

// POST /api/me/team-issues: what one new issue for the Backlog would be on GitHub. Nothing is sent.
export async function POST(request: Request) {
  return answer(request, newIssueSchema, (db, publisher, who, body) => makeIssue(db, publisher, who.userId, body, new Date()));
}

// PUT /api/me/team-issues: sends that list, or the one of an issue that they take.
export async function PUT(request: Request) {
  return answer(request, pressSchema, (db, publisher, who, { list }) => runPublish(db, publisher, who, list));
}
