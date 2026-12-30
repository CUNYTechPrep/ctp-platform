// Test sessions for the page-error gate. The gate does not use GitHub or
// email: for each signed-in viewer it inserts a row in the `sessions` table for
// a seeded user and sends the cookie Better Auth would have set. The cookie is
// the session token plus an HMAC-SHA256 signature made with BETTER_AUTH_SECRET
// (better-call's signCookieValue). Each run marks its rows with its own user
// agent (gateUserAgent(runId)), so overlapping runs cannot touch each other's
// sessions. A run deletes its own rows at the end; a run that was killed leaves
// rows that stay until they expire (within the hour). A later run removes those
// once they have expired, not before.
//
// The gate refuses to run against a database that is not on this machine.

import { createHmac, randomBytes, randomUUID } from "node:crypto";
import pg from "pg";

import { GATE_USER_AGENT, SESSION_COOKIE } from "./config.mjs";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const SESSION_LIFETIME_MS = 60 * 60 * 1000;

/**
 * True when a host value names this machine: a loopback name or address, or a
 * Unix socket directory (an absolute path). An empty value is not local: pg
 * would fall back to PGHOST for it.
 */
function isLocalHost(host) {
  return host.startsWith("/") || LOCAL_HOSTS.has(host);
}

/**
 * Checks every host pg would connect to, not only the URL's hostname. pg lets
 * `?host=` and `?hostaddr=` in the query string override the hostname, so
 * every value that can set the address is checked here.
 */
export function assertLocalDatabase(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("DATABASE_URL is not a valid URL. Copy .env.example to .env and set it to local Postgres.");
  }
  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new Error(`The page-error gate only runs against a postgresql:// URL. DATABASE_URL uses "${parsed.protocol}".`);
  }
  const hosts = [parsed.hostname.replace(/^\[(.+)\]$/, "$1")];
  // A repeated parameter (?host=a&host=b) is valid for pg, and pg keeps the last
  // value, so every value is checked, not only the first.
  for (const name of ["host", "hostaddr"]) {
    hosts.push(...parsed.searchParams.getAll(name));
  }
  const remote = hosts.filter((host) => !isLocalHost(host));
  if (remote.length) {
    const shown = remote.map((host) => `"${host}"`).join(", ");
    throw new Error(
      `The page-error gate writes test sessions, so it only runs against a local database. DATABASE_URL would connect to ${shown}. ` +
        "Check the host in the URL and any ?host= or ?hostaddr= parameter.",
    );
  }
}

/** The cookie value Better Auth would set for this token (URL-encoded token.signature). */
export function signedSessionCookie(token, secret) {
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  return encodeURIComponent(`${token}.${signature}`);
}

export async function connect(databaseUrl) {
  assertLocalDatabase(databaseUrl);
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  return client;
}

/** Looks up the seeded viewer accounts and profiles. Throws with the fix when something is missing. */
export async function checkSeed(client, viewers, requiredProfiles) {
  const emails = viewers.filter((v) => v.email).map((v) => v.email);
  const users = await client.query("select id, email, role, status from users where email = any($1)", [emails]);
  const profiles = await client.query(`select "publicId" from profiles where "publicId" = any($1::uuid[])`, [requiredProfiles]);

  const missing = [];
  for (const email of emails) {
    const row = users.rows.find((u) => u.email === email);
    if (!row) missing.push(`user ${email}`);
    else if (row.status !== "ACTIVE") missing.push(`user ${email} is ${row.status}, not ACTIVE`);
  }
  for (const id of requiredProfiles) {
    if (!profiles.rows.some((p) => p.publicId === id)) missing.push(`profile ${id}`);
  }
  if (missing.length) {
    throw new Error(`The seed data the page-error gate needs is missing: ${missing.join(", ")}. Run pnpm db:seed.`);
  }
  return new Map(users.rows.map((row) => [row.email, row]));
}

/** Finds the homework in SEEDED_WORK. Returns Map name -> submission id, without the ones that aren't there. */
export async function findSeededWork(client, wanted) {
  const found = new Map();
  for (const [name, { problem, by = null, notBy = null }] of Object.entries(wanted)) {
    const { rows } = await client.query(
      `select s.id from submissions s join homework_items i on i.id = s."itemId" join users u on u.id = s."userId"
       where i.slug = $1 and u.email like '%@example.com' and ($2::text is null or u.email = $2) and ($3::text is null or u.email <> $3)
       order by u.email limit 1`,
      [problem, by, notBy],
    );
    if (rows[0]) found.set(name, rows[0].id);
  }
  return found;
}

/** Puts the ids into the paths. Throws with the fix when a check needs work that isn't there. */
export function fillWork(jobs, found) {
  return jobs.map((job) => ({
    ...job,
    path: job.path.replace(/\{work:([^}]+)\}/g, (_match, name) => {
      if (!found.has(name)) throw new Error(`The seeded homework the page-error gate needs is missing: ${name}. Run pnpm db:seed.`);
      return found.get(name);
    }),
  }));
}

/** Puts the ids of a seeded section's classes into the paths, from its address and the week: {class:friday 1}. */
export async function fillClasses(client, jobs) {
  const wanted = [...new Set(jobs.flatMap(({ path }) => [...path.matchAll(/\{class:([^}]+)\}/g)].map((match) => match[1])))];
  const found = new Map();
  for (const name of wanted) {
    const [slug, week] = name.split(" ");
    const { rows } = await client.query('select c.id from class_sessions c join sections s on s.id = c."sectionId" where s.slug = $1 and c.week = $2 order by c."startsAt" desc limit 1', [slug, Number(week)]);
    if (!rows[0]) throw new Error(`The seed data the page-error gate needs is missing: the class ${name}. Run pnpm db:seed.`);
    found.set(name, rows[0].id);
  }
  return jobs.map((job) => ({ ...job, path: job.path.replace(/\{class:([^}]+)\}/g, (_match, name) => found.get(name)) }));
}

/** Puts the ids of seeded sections into the paths, from their address: {section:friday}. */
export async function fillSections(client, jobs) {
  const wanted = [...new Set(jobs.flatMap(({ path }) => [...path.matchAll(/\{section:([^}]+)\}/g)].map((match) => match[1])))];
  const found = new Map();
  for (const slug of wanted) {
    const { rows } = await client.query('select s.id from sections s join semesters t on t.id = s."semesterId" where s.slug = $1 order by t."startsOn" desc limit 1', [slug]);
    if (!rows[0]) throw new Error(`The seed data the page-error gate needs is missing: the section ${slug}. Run pnpm db:seed.`);
    found.set(slug, rows[0].id);
  }
  return jobs.map((job) => ({ ...job, path: job.path.replace(/\{section:([^}]+)\}/g, (_match, slug) => found.get(slug)) }));
}

/** Puts the ids of seeded accounts into the paths, from their email: {user:someone@example.com}. */
export async function fillUsers(client, jobs) {
  const emailsIn = (path) => [...path.matchAll(/\{user:([^}]+)\}/g)].map((match) => match[1]);
  const emails = [...new Set(jobs.flatMap(({ path }) => emailsIn(path)))];
  if (emails.length === 0) return jobs;
  const { rows } = await client.query("select id, email from users where email = any($1) and email like '%@example.com'", [emails]);
  return jobs.map((job) => ({
    ...job,
    path: job.path.replace(/\{user:([^}]+)\}/g, (_match, email) => {
      const row = rows.find((user) => user.email === email);
      if (!row) throw new Error(`The seed data the page-error gate needs is missing: user ${email}. Run pnpm db:seed.`);
      return row.id;
    }),
  }));
}

/** The user agent that marks one run's sessions. */
export const gateUserAgent = (runId) => `${GATE_USER_AGENT} run=${runId}`;

/**
 * Deletes gate sessions that have expired. A run that is still going never
 * has one (its rows live for an hour), so another run's live sessions are safe.
 */
export async function removeStaleGateSessions(client) {
  await client.query('delete from sessions where "userAgent" like $1 and "expiresAt" < now()', [`${GATE_USER_AGENT}%`]);
}

/**
 * Inserts one session per viewer. Returns Map viewerId -> { token, cookieValue }.
 * `users` is the Map from checkSeed, keyed by email. `userAgent` marks this run's rows.
 */
export async function openSessions(client, viewers, users, secret, userAgent) {
  const sessions = new Map();
  // All rows or none: if one insert fails, the caller never gets the token map, so
  // rows already written would be left for the expiry sweep to find.
  await client.query("BEGIN");
  try {
    for (const viewer of viewers) {
      if (!viewer.email) continue;
      const user = users.get(viewer.email);
      const token = randomBytes(32).toString("base64url");
      await client.query(
        'insert into sessions (id, token, "userId", "expiresAt", "userAgent", "needsCode", "updatedAt") values ($1, $2, $3, $4, $5, false, now())',
        [randomUUID(), token, user.id, new Date(Date.now() + SESSION_LIFETIME_MS), userAgent],
      );
      sessions.set(viewer.id, { token, cookieName: SESSION_COOKIE, cookieValue: signedSessionCookie(token, secret) });
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
  return sessions;
}

/**
 * Deletes this run's session rows. Every row is tried, even after one delete
 * fails. If any fails, throws one error with the count and the database error
 * codes. It never includes a token.
 */
export async function closeSessions(client, sessions) {
  const failures = [];
  for (const { token } of sessions.values()) {
    try {
      await client.query("delete from sessions where token = $1", [token]);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length) {
    const codes = [...new Set(failures.map((error) => error.code || "unknown"))].join(", ");
    throw new Error(
      `${failures.length} of ${sessions.size} gate test session row(s) could not be deleted (database error: ${codes}). ` +
        "The rows expire within an hour, and a later run removes them once they have expired.",
    );
  }
}
