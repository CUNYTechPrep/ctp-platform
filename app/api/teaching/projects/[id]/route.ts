import { readJson } from "@/lib/api/respond";
import { withReviewer } from "@/lib/homework/reviewer-request";
import { pageAnswer, wrongBody } from "@/lib/pitches/answer";
import { changeList } from "@/lib/pitches/list";
import { listChangeSchema } from "@/lib/pitches/list-change";

export const dynamic = "force-dynamic";

// POST /api/teaching/projects/[id]: an instructor changes a section's voting list or its two dates. It answers with the page as it is now.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withReviewer(request, async ({ db, viewer }) => {
    const change = listChangeSchema.safeParse(await readJson(request));
    if (!change.success) return wrongBody(change.error.issues[0]);
    return pageAnswer(await changeList(db, viewer, id, change.data, () => new Date()));
  });
}
