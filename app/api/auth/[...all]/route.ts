import { withAuth } from "@/lib/auth/runtime";

// Better Auth owns everything under /api/auth: GitHub OAuth, magic link, session
// and sign-out. The handler is built per request (see lib/auth/create-auth.ts).
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return withAuth((auth) => auth.handler(request));
}

export async function POST(request: Request) {
  return withAuth((auth) => auth.handler(request));
}
