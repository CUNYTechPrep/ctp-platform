import { withDb } from "@/lib/db";
import { errorKind, logError } from "@/lib/observability/log";

// Always answer live; never serve a cached result.
export const dynamic = "force-dynamic";

// GET /api/health is a liveness check that does not touch the database, so
// anonymous traffic costs no connection. GET /api/health?check=db also runs
// SELECT 1 through Prisma, for operators who want the database checked.
// Error details stay in the server log (error name only), so no stack traces,
// hosts or credentials reach the client.
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("check") !== "db") {
    return Response.json({ ok: true });
  }
  try {
    await withDb((db) => db.$queryRaw`SELECT 1`);
    return Response.json({ ok: true, db: "up" });
  } catch (error) {
    logError("health: database check failed", { error: errorKind(error) });
    return Response.json({ ok: false, db: "down" }, { status: 503 });
  }
}
