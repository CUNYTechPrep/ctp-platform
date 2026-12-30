import { z } from "zod";

import { readJson } from "@/lib/api/respond";
import { withFellow } from "@/lib/homework/fellow-request";
import { otherPerson, pageAnswer, wrongBody } from "@/lib/pitches/answer";
import { pitchSchema } from "@/lib/pitches/rules";
import { savePitch, withdrawPitch } from "@/lib/pitches/service";

export const dynamic = "force-dynamic";

/** `expected` is the save that theirs builds on. A null pitch withdraws it. */
const bodySchema = z.union([
  z.strictObject({ openedBy: z.string().min(1).max(100), expected: z.iso.datetime(), pitch: z.null() }),
  z.strictObject({ openedBy: z.string().min(1).max(100), expected: z.iso.datetime().nullable(), pitch: pitchSchema }),
]);

// POST /api/homework/items/[id]/pitch: a fellow pitches a project, changes their pitch or withdraws it.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: itemId } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success) return wrongBody(undefined);
    const { openedBy, expected, pitch } = body.data;
    if (openedBy !== userId) return otherPerson();
    const who = { place, userId, itemId };
    const now = () => new Date();
    return pageAnswer(pitch === null ? await withdrawPitch(db, who, expected!, now) : await savePitch(db, who, pitch, expected, now));
  });
}
