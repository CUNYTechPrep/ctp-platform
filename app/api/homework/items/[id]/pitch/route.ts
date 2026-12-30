import { z } from "zod";

import { readJson } from "@/lib/api/respond";
import { withFellow } from "@/lib/homework/fellow-request";
import { otherPerson, pageAnswer, wrongBody } from "@/lib/pitches/answer";
import { pitchSchema } from "@/lib/pitches/rules";
import { savePitch, withdrawPitch } from "@/lib/pitches/service";

export const dynamic = "force-dynamic";

/** `expected` is the save that theirs builds on. A null pitch withdraws it. `replaces` is the vote that a new one takes the place of. */
const bodySchema = z.union([
  z.strictObject({ openedBy: z.string().min(1).max(100), expected: z.iso.datetime(), pitch: z.null() }),
  z.strictObject({ openedBy: z.string().min(1).max(100), expected: z.iso.datetime().nullable(), replaces: z.iso.datetime().nullable().default(null), pitch: pitchSchema }),
]);

// POST /api/homework/items/[id]/pitch: a fellow pitches a project, changes their pitch or withdraws it.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: itemId } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success) return wrongBody(undefined);
    const { data } = body;
    if (data.openedBy !== userId) return otherPerson();
    const who = { place, userId, itemId };
    const now = () => new Date();
    return pageAnswer(data.pitch === null ? await withdrawPitch(db, who, data.expected, now) : await savePitch(db, who, data, now));
  });
}
