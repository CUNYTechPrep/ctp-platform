import type { z } from "zod";

import { changeByOwner, deleteBrought, deleteSchema, ownerChangeSchema } from "@/lib/ai/brought-backends";
import { endPartnerKeys } from "@/lib/ai/end-partner-keys";
import { ownerRequest } from "@/lib/ai/owner-request";
import { saveResponse } from "@/lib/ai/router-answer";
import { errorResponse, readJson } from "@/lib/api/respond";

export const dynamic = "force-dynamic";

const message = (error: z.ZodError) => error.issues[0]?.message ?? "Check what you typed.";

// PUT /api/partner/backends: the models that an EPL partner offers on a backend they brought, and their own limits for it.
export async function PUT(request: Request) {
  return ownerRequest(request, async ({ db, ownerId, router }) => {
    const parsed = ownerChangeSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", message(parsed.error));
    return saveResponse(await changeByOwner(db, router, { ownerId, ...parsed.data }));
  });
}

// DELETE /api/partner/backends: deletes one of theirs for good, with its key in the router.
export async function DELETE(request: Request) {
  return ownerRequest(request, async ({ db, ownerId, router }) => {
    const parsed = deleteSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", message(parsed.error));
    const result = await deleteBrought(db, router, { ownerId, ...parsed.data });
    // The fellows' keys for it do nothing anymore.
    if (result.ok) await endPartnerKeys(db, ownerId);
    return saveResponse(result);
  });
}
