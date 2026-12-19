// Gate self-test fixture: a route handler that answers HTTP 500.
export async function GET() {
  return new Response("gate fixture: broken route", { status: 500 });
}
