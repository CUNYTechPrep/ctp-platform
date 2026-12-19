import { withDb } from "@/lib/db";

// Always check the database live; never serve a cached answer.
export const dynamic = "force-dynamic";

// Returns a fixed body. Error details stay in the server log (error name only),
// so no stack traces, hosts or credentials reach the client.
export async function GET() {
  try {
    await withDb((db) => db.$queryRaw`SELECT 1`);
    return Response.json({ ok: true, db: "up" });
  } catch (error) {
    console.error("health: database check failed", error instanceof Error ? error.name : "unknown");
    return Response.json({ ok: false, db: "down" }, { status: 503 });
  }
}
