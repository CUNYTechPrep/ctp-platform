import { z } from "zod";

import { readJson } from "@/lib/api/respond";
import { withFellow } from "@/lib/homework/fellow-request";
import { otherPerson, pageAnswer, wrongBody } from "@/lib/pitches/answer";
import { voteSchema } from "@/lib/pitches/rules";
import { saveVote } from "@/lib/pitches/service";

export const dynamic = "force-dynamic";

const bodySchema = z.strictObject({ openedBy: z.string().min(1).max(100), /** The save that theirs builds on. */ expected: z.iso.datetime().nullable(), vote: voteSchema });

// POST /api/homework/items/[id]/vote: a fellow votes for a project, or changes their vote.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: itemId } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success) return wrongBody(body.error.issues.find(({ path }) => path[0] === "vote"));
    const { openedBy, expected, vote } = body.data;
    if (openedBy !== userId) return otherPerson();
    return pageAnswer(await saveVote(db, { place, userId, itemId }, vote, expected, () => new Date()));
  });
}
