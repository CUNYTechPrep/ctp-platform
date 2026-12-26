import { sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { readSignInLink, verifyRequest } from "@/lib/auth/sign-in-link";

// The button on /sign-in/confirm. Better Auth does the rest: it signs them in,
// or sends them to the sign-in page with the reason.
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  const form = await request.formData().catch(() => null);
  const link = readSignInLink((name) => form?.get(name));
  if (!link) return new Response(null, { status: 303, headers: { Location: "/sign-in?error=INVALID_TOKEN", "Cache-Control": "no-store" } });
  return withAuth((auth) => auth.handler(verifyRequest(request, link)));
}
