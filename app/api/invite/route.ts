import { readBodyLimited } from "@/lib/api/body";
import { sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { createSignInPath } from "@/lib/auth/verification";
import { invitationForToken } from "@/lib/invitations/link";

export const dynamic = "force-dynamic";

const goTo = (path: string) => new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

// POST /api/invite: the button on the page behind an invitation email's link. A
// plain form, so it works before the page's code has loaded. Signs the invited
// email in through Better Auth's own link endpoint, with the usual checks there.
export async function POST(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  const body = await readBodyLimited(request, 2_000);
  const token = body && new URLSearchParams(new TextDecoder().decode(body)).get("token");
  if (!token) return goTo("/sign-in?error=invitation_ended");

  return withAuth(async (auth, db, { config }) => {
    const now = new Date();
    const invitation = await invitationForToken(db, config.secret, token, now);
    if (!invitation) return goTo("/sign-in?error=invitation_ended");
    return goTo(await createSignInPath((await auth.$context).internalAdapter, invitation, now));
  });
}
