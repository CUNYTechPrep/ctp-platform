// The tests make and delete people, so they get a database of their own beside
// the one in DATABASE_URL. Pure, unit tested.

const THIS_COMPUTER = new Set(["localhost", "127.0.0.1", "[::1]"]);
const MAX_NAME_BYTES = 63;

export type TestDatabase = { url: string; name: string } | { problem: string };

/**
 * `ctp_dev` becomes `ctp_dev_test` on the same Postgres. Never one on another
 * computer: that can be staging, production or a teammate's. Null when there's
 * no DATABASE_URL.
 */
export function testDatabase(databaseUrl: string | undefined): TestDatabase | null {
  if (!databaseUrl) return null;
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    return { problem: "DATABASE_URL isn't an address." };
  }
  // ?host= in the address would win over the host in front.
  if (!THIS_COMPUTER.has(url.hostname) || url.searchParams.has("host") || url.searchParams.has("hostaddr")) return { problem: "DATABASE_URL is a database on another computer." };
  const from = decodeURIComponent(url.pathname.slice(1));
  if (!from) return { problem: "DATABASE_URL doesn't name a database." };
  const name = from.endsWith("_test") ? from : `${from}_test`;
  if (Buffer.byteLength(name) > MAX_NAME_BYTES) return { problem: "The name of the database in DATABASE_URL is too long to add _test to." };
  url.pathname = `/${encodeURIComponent(name)}`;
  return { url: url.toString(), name };
}
