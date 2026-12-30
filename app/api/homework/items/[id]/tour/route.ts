import { z } from "zod";

import { readJson } from "@/lib/api/respond";
import { withFellow } from "@/lib/homework/fellow-request";
import { otherPerson, pageAnswer, wrongBody } from "@/lib/pitches/answer";
import { saveStep } from "@/lib/tours/service";
import { STEPS } from "@/lib/tours/steps";

export const dynamic = "force-dynamic";

const bodySchema = z.strictObject({ openedBy: z.string().min(1).max(100), step: z.enum(STEPS), answer: z.string().max(10).optional() });

// POST /api/homework/items/[id]/tour: a fellow did one step of a tour.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: itemId } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success) return wrongBody(undefined);
    const { openedBy, ...step } = body.data;
    if (openedBy !== userId) return otherPerson();
    return pageAnswer(await saveStep(db, { place, userId, itemId }, step, () => new Date()));
  });
}
