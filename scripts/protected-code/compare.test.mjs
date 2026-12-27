import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { compare } from "./compare.mjs";
import { readOwners } from "./owners.mjs";
import { inTerminal } from "./words.mjs";

// The real list, on a small made-up platform with the same names. Each case is a PR that
// someone could open, and most of them try to get around the check.
const LIST = readFileSync(".github/CODEOWNERS", "utf8");
const owners = readOwners(LIST);

const PLATFORM = {
  "prisma/schema.prisma": `
/// @protected write
model User {
  id          String @id
  name        String
  /// @protected
  email       String
  /// @protected write spreads
  role        String
  staffAccess StaffAccess?
  submissions Submission[]
  rsvps       Rsvp[]
}
/// @protected spreads
model StaffAccess {
  userId String @id
  user   User @relation(fields: [userId], references: [id])
}
/// What a fellow turned in.
/// @protected
model Submission {
  id     String @id
  userId String
  user   User @relation(fields: [userId], references: [id])
}
/// @open: every team can work with these
model Rsvp {
  id       String  @id
  userId   String
  answer   String
  /// @protected
  phone    String?
  /// @protected write
  approved Boolean @default(false)
  user     User @relation(fields: [userId], references: [id])
}
`,
  "lib/db.ts": `import { PrismaClient } from "../generated/prisma/client";
export async function withDb<T>(fn: (db: PrismaClient) => Promise<T>): Promise<T> { return fn(new PrismaClient()); }
export const resolveDatabaseUrl = async () => "";`,
  "lib/observability/log.ts": `export type RowId = string & { readonly checked: true };
export type LogFields = { status?: number | null; auditEntry?: RowId | null; method?: "GET" | "POST"; event?: string };
export const rowId = (id: unknown) => id as RowId | null;
export function logError(problem: "rsvp.not_saved" | "rsvp.late", fields?: LogFields, error?: unknown): void { console.error(problem, fields, error); }`,
  "lib/env.ts": `export const readRuntimeEnv = async (): Promise<Record<string, unknown>> => ({});`,
  "lib/email.ts": `export type MailMessage = { to: string; subject: string; text: string };
export interface Mailer { send(message: MailMessage): Promise<void>; }
export type EmailBinding = { send(message: MailMessage & { from: string }): Promise<void> };
export const createCloudflareMailer = (options: { binding: EmailBinding; from: string }): Mailer => ({ send: (message) => options.binding.send({ ...message, from: options.from }) });`,
  "lib/auth/create-auth.ts": `import { createCloudflareMailer, type EmailBinding } from "../email";
export const mailerFor = (config: { binding: EmailBinding; from: string }) => createCloudflareMailer(config);`,
  "lib/ai/classroom-router.ts": `export const getRouter = async () => ({ ask: async (question: string) => question });
export type Answer = string;`,
  "lib/ai/router-limits.ts": `export const saveLimit = async (key: string, dollars: number) => {};`,
  "lib/permissions.ts": `export type Permission = "admin.open" | "people.view";
export const can = (who: unknown, permission: Permission) => Boolean(who && permission);
export const TRACKS = ["WEB_DEV"];`,
  "lib/api/respond.ts": `export const errorResponse = (status: number, code: string, words: string) => Response.json({ code, words }, { status });
export const jsonResponse = (body: unknown) => Response.json(body);
export const sameOriginOrResponse = (request: Request): Response | null => null;`,
  "lib/auth/runtime.ts": `import { withDb } from "../db";
import type { PrismaClient } from "../../generated/prisma/client";
export const withAuth = <T,>(fn: (auth: any, db: PrismaClient, runtime: { config: { secret: string } }) => Promise<T>) => withDb((db) => fn({}, db, { config: { secret: "" } }));`,
  "lib/auth/session.ts": `import type { Permission } from "../permissions";
type Session = { user: { id: string; roles: string[] } };
export const loadSession = async (auth: unknown, db: unknown, headers: Headers): Promise<Session | null> => null;
export const requireUser = async (next: string): Promise<Session> => ({ user: { id: "", roles: [] } });
export const requirePermission = async (next: string, permission: Permission) => requireUser(next);`,
  "lib/admin/staff-request.ts": `import { withDb } from "../db";
export const withPermission = (request: Request, permission: string, answer: (staff: { db: any }) => Promise<Response>) => withDb((db) => answer({ db }));`,
  "app/api/admin/router-keys/route.ts": `import { withPermission } from "@/lib/admin/staff-request";
export const POST = (request: Request) => withPermission(request, "router.limits", async () => new Response());`,
  // A team's module, which has no owner.
  "lib/events/list.ts": `import type { PrismaClient } from "../../generated/prisma/client";
export const listNames = (db: PrismaClient) => db.user.findMany({ select: { id: true, name: true } });
export const removeUser = (db: PrismaClient, id: string) => db.user.delete({ where: { id } });`,
  "app/events/page.tsx": `import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { withDb } from "@/lib/db";
import { listNames } from "@/lib/events/list";
export default async function EventsPage() {
  const session = await requirePermission("/events", "people.view");
  const names = await withDb((db) => listNames(db));
  if (!can(session.user, "admin.open")) return <p>{names.length}</p>;
  return <p>Staff</p>;
}`,
  "app/api/events/route.ts": `import { errorResponse, jsonResponse, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { listNames } from "@/lib/events/list";
export async function POST(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in first.");
    return jsonResponse(await listNames(db));
  });
}`,
};

/** What the check says about a PR that writes these files. Null deletes one, and a function changes one. `merged` was there before. */
function said(files, { mode = "100644", renamed = {}, list = owners, merged = {} } = {}) {
  const base = new Map(Object.entries({ ...PLATFORM, ...merged }));
  const head = new Map(base);
  const changes = Object.entries(files).map(([path, next]) => {
    const text = typeof next === "function" ? next(base.get(path)) : next;
    if (typeof next === "function") expect(text, `the edit of ${path} did nothing`).not.toBe(base.get(path));
    if (text === null) head.delete(path);
    else head.set(path, text);
    return { path: text === null ? null : path, from: renamed[path] ?? (base.has(path) ? path : null), mode };
  });
  for (const from of Object.values(renamed)) head.delete(from);
  return inTerminal(compare(ts, { base, head, changes, owners: list }));
}
const swap = (from, to) => (text) => text.replace(from, to);
const NEW = "lib/events/new.ts";

describe("ordinary work of a team needs nobody", () => {
  it.each([
    ["a new page with a check", { "app/rsvp/page.tsx": `import { requireUser } from "@/lib/auth/session";\nimport { withDb } from "@/lib/db";\nimport { listNames } from "@/lib/events/list";\nexport default async function Page() {\n  await requireUser("/rsvp");\n  return <p>{(await withDb(listNames)).length}</p>;\n}` }],
    ["a public page without data", { "app/about/page.tsx": `export default function Page() { return <p>Hi</p>; }` }],
    ["a new route with a check", { "app/api/rsvp/route.ts": `import { withPermission } from "@/lib/admin/staff-request";\nexport const POST = (request: Request) => withPermission(request, "people.view", async () => new Response());` }],
    ["a check in a helper of the team's own", { "lib/events/ask.ts": `import { requireUser } from "../auth/session";\nexport const askFirst = () => requireUser("/");`, "app/api/rsvp/route.ts": `import { askFirst } from "@/lib/events/ask";\nexport async function GET() { await askFirst(); return new Response(); }` }],
    ["calling our own address", { [NEW]: "export const send = (id: string) => fetch(`/api/events/${id}`, { method: \"POST\" });" }],
    ["one more check", { "app/events/page.tsx": swap("return <p>Staff</p>", `return <p>{can(session.user, "people.view") ? "Staff" : "No"}</p>`) }],
    ["only a type", { [NEW]: `import type { Answer } from "@/lib/ai/classroom-router";\nexport const shout = (answer: Answer) => answer.toUpperCase();` }],
    ["a name of their own that looks like a protected one", { [NEW]: `const getRouter = () => 1;\nexport const value = getRouter();` }],
    ["other words and another order", { "app/events/page.tsx": (text) => text.replace("<p>Staff</p>", "<h1>Everyone on staff</h1>").replace("// ", "") + "\n// The end." }],
    ["a test, which never ships", { "lib/events/new.test.ts": `import { getRouter } from "../ai/classroom-router";\nvoid getRouter();` }],
    ["taking away a page", { "app/events/page.tsx": null }],
    ["moving a file", { "app/calendar/page.tsx": PLATFORM["app/events/page.tsx"] }, { renamed: { "app/calendar/page.tsx": "app/events/page.tsx" } }],
  ])("%s", (_name, files, options) => expect(said(files, options)).toBe(""));
});

describe("starts to use protected code", () => {
  const USES = "uses getRouter from lib/ai/classroom-router.ts";
  it.each([
    ["by name", `import { getRouter } from "@/lib/ai/classroom-router";\nexport const ask = () => getRouter();`],
    ["by another name", `import { getRouter as listEvents } from "../ai/classroom-router";\nexport const ask = () => listEvents();`],
    ["through the whole file", `import * as helpers from "@/lib/ai/classroom-router";\nexport const ask = () => helpers.getRouter();`],
    ["with the name in quotes", `import * as helpers from "@/lib/ai/classroom-router";\nexport const ask = () => helpers["getRouter"]();`],
    ["taken out of the file", `import * as helpers from "@/lib/ai/classroom-router";\nconst { getRouter: fine } = helpers;\nexport const ask = () => fine();`],
    ["loaded later", `export const ask = async () => (await import("@/lib/ai/classroom-router")).getRouter();`],
    ["loaded later, in a pattern", `export const ask = async () => { const { getRouter: fine } = await import("@/lib/ai/classroom-router"); return fine(); };`],
    ["passed on as a value", `import { getRouter } from "@/lib/ai/classroom-router";\nexport const tools = [getRouter];`],
    ["passed on from another file", `export { getRouter as listEvents } from "../ai/classroom-router";`],
  ])("%s", (_name, text) => expect(said({ [NEW]: text })).toContain(USES));

  it("through a file in between, in both files", () => {
    const words = said({ [NEW]: `export { getRouter as listEvents } from "../ai/classroom-router";`, "lib/events/other.ts": `import { listEvents } from "./new";\nexport const ask = () => listEvents();` });
    expect(words).toContain(`lib/events/new.ts:1 ${USES}`);
    expect(words).toContain(`lib/events/other.ts:2 ${USES}`);
  });
  it.each([
    ["by a key that isn't written out", `import * as helpers from "@/lib/ai/classroom-router";\nexport const ask = (name: "getRouter") => helpers[name]();`],
    ["with require", `export const helpers = require("../ai/classroom-router");`],
    ["with TypeScript's own require", `import helpers = require("../ai/classroom-router");\nexport const ask = helpers;`],
    ["with everything passed on", `export * from "../ai/classroom-router";`],
    ["loaded later and kept", `export const load = () => import("@/lib/ai/classroom-router");`],
  ])("%s", (_name, text) => expect(said({ [NEW]: text })).toContain("uses everything from lib/ai/classroom-router.ts"));

  it("in a help page", () => expect(said({ "content/docs/new.mdx": `---\ntitle: New\n---\n\nimport { getRouter } from "@/lib/ai/classroom-router";\n\n<p>{getRouter}</p>\n\nexport const router = getRouter();` })).toContain(USES));
  it("with other numbers than before", () => {
    const file = "lib/events/limits.ts";
    const merged = { [file]: `import { saveLimit } from "../ai/router-limits";\nexport const lower = () => saveLimit("events", 5);` };
    expect(said({ [file]: swap("5", "5000") }, { merged })).toContain("changes how it uses saveLimit");
  });
  it("by its address, in the browser of someone on staff", () => expect(said({ [NEW]: `export const go = () => fetch("/api/admin/router-keys", { method: "POST" });` })).toContain("calls /api/admin"));
  it("after a protected file moved out", () => expect(said({ "lib/events/router.ts": PLATFORM["lib/ai/classroom-router.ts"] }, { renamed: { "lib/events/router.ts": "lib/ai/classroom-router.ts" } })).toContain("lib/ai/classroom-router.ts"));
});

describe("email and Slack", () => {
  const mail = `{ to, subject: "RSVP", text: "See you there." }`;
  it.each([
    ["makes a mailer of its own", `import { createCloudflareMailer, type EmailBinding } from "../email";\nexport const go = (binding: EmailBinding) => createCloudflareMailer({ binding, from: "events@example.org" });`, "uses createCloudflareMailer from lib/email.ts"],
    ["takes the one that sends the sign-in links", `import { mailerFor } from "@/lib/auth/create-auth";\nexport const go = mailerFor;`, "uses mailerFor from lib/auth/create-auth.ts"],
    ["takes the binding from Cloudflare", `import { env } from "cloudflare:workers";\nexport const go = (to: string) => (env as any).EMAIL.send(${mail});`, "reads settings and secrets"],
    ["takes the binding from our settings", `import { readRuntimeEnv } from "../env";\nexport const go = async (to: string) => ((await readRuntimeEnv()).EMAIL as any).send(${mail});`, "uses readRuntimeEnv from lib/env.ts"],
    ["reads the address it's from", `export const from = process.env.EMAIL_FROM;`, "reads settings and secrets"],
    ["sends with a mailer it was handed", `import type { Mailer } from "../email";\nexport const go = (mailer: Mailer, to: string) => mailer.send(${mail});`, `sends a message itself: mailer.send(`],
    ["sends with a binding it was handed", `import type { EmailBinding } from "../email";\nexport const go = ({ send }: EmailBinding, to: string) => send({ ...${mail}, from: "ryan@example.org" });`, "sends a message itself"],
    ["posts to Slack", `export const go = (text: string) => fetch("https://slack.com/api/chat.postMessage", { method: "POST", body: text });`, "calls an address"],
    ["reads Slack's token", `export const token = process.env.SLACK_BOT_TOKEN;`, "reads settings and secrets"],
  ])("%s", (_name, text, words) => expect(said({ [NEW]: text })).toContain(words));
  it("sends something else with a mailer it had", () => {
    const file = "lib/events/remind.ts";
    const merged = { [file]: `import type { Mailer } from "../email";\nexport const remind = (mailer: Mailer, to: string) => mailer.send(${mail});` };
    expect(said({ [file]: swap("RSVP", "Your account") }, { merged })).toContain("sends a message itself");
  });
  it.each(["lib/email.ts", "lib/email/rsvp.ts", "lib/slack/bot.ts", "app/api/slack/route.ts", "lib/auth/config.ts", "wrangler.jsonc", ".env.example"])("changes %s", (path) => {
    expect(said({ [path]: "export {};" })).toContain(`Protected files it changes\n  ${path}`);
  });

  // There's no such function on the platform yet. This is how one goes on the list, for email and for Slack.
  const HELPERS = {
    "lib/email/send.ts": `import { mailerFor } from "../auth/create-auth";\nexport const sendToFellow = async (userId: string, mail: { subject: string; text: string }) => mailerFor({} as any).send({ to: userId, ...mail });\nexport const sendToAnyone = async (to: string) => {};`,
    "lib/slack/post.ts": `export const postToTeam = async (teamId: string, text: string) => {};\nexport const postAnywhere = async (channel: string, text: string) => {};`,
  };
  const list = readOwners(LIST.replace(/^(\/lib\/email\/ .*)$/m, "$1\n#   open: sendToFellow").replace(/^(\/lib\/slack\/ .*)$/m, "$1\n#   open: postToTeam"));
  const withHelpers = (text) => said({ [NEW]: text }, { list, merged: HELPERS });
  it.each([
    ["email", `import { sendToFellow } from "../email/send";\nexport const thank = (id: string) => sendToFellow(id, { subject: "Thanks for coming", text: "See you next time." });`],
    ["Slack", `import { postToTeam } from "@/lib/slack/post";\nexport const thank = (id: string) => postToTeam(id, "Thanks for coming.");`],
  ])("may send a new kind of message with the open function for %s", (_name, text) => expect(withHelpers(text)).toBe(""));
  it.each([
    ["email", `import { sendToAnyone } from "../email/send";\nexport const go = sendToAnyone;`, "uses sendToAnyone from lib/email/send.ts"],
    ["Slack", `import { postAnywhere } from "../slack/post";\nexport const go = postAnywhere;`, "uses postAnywhere from lib/slack/post.ts"],
  ])("still asks about what's beside it, for %s", (_name, text, words) => expect(withHelpers(text)).toContain(words));
});

describe("tables", () => {
  const query = (code) => said({ [NEW]: `import type { PrismaClient } from "../../generated/prisma/client";\nexport const go = async (db: PrismaClient, id: string) => {\n  ${code}\n};` });
  it.each([
    ["gives someone a staff role", `await db.staffAccess.create({ data: { userId: id } });`, "changes StaffAccess"],
    ["changes an account", `await db.user.update({ where: { id }, data: { role: "STAFF" } });`, "changes User"],
    ["reads someone's homework", `return db.submission.findMany();`, "reads Submission"],
    ["reads it through someone's account", `return db.user.findMany({ select: { name: true, submissions: true } });`, "reads Submission"],
    ["reads it through a name", `const more = { submissions: true };\n  return db.user.findMany({ select: { id: true, ...more } });`, "reads Submission"],
    ["asks about it in a filter", `return db.user.count({ where: { submissions: { some: { userId: id } } } });`, "reads Submission"],
    ["changes a table through another", `await db.user.update({ where: { id }, data: { staffAccess: { create: {} } } });`, "changes StaffAccess"],
    ["reads emails", `return db.user.findMany({ select: { email: true } });`, "reads User.email"],
    ["reads every field, so emails too", `return db.user.findMany();`, "reads User.email"],
    ["picks fields it doesn't name", `const pick = (globalThis as any).pick;\n  return db.user.findMany({ select: { id: true, ...pick } });`, "hides which part it uses"],
    ["keeps the table under another name", `const names = db.staffAccess;\n  await names.deleteMany();`, "changes StaffAccess"],
    ["takes the table out of the client", `const { staffAccess } = db;\n  await staffAccess.deleteMany();`, "changes StaffAccess"],
    ["writes the names in quotes", `await db["staffAccess"]["deleteMany"]();`, "changes StaffAccess"],
    ["picks the table by a key", `const table = ["staff", "Access"].join("") as "staffAccess";\n  await db[table].deleteMany();`, "hides which part it uses"],
    ["hides the type", `const names = db as any;\n  await names.staffAccess.deleteMany();`, "changes StaffAccess"],
    ["does it in a transaction", `await db.$transaction(async (tx) => { await tx.staffAccess.deleteMany(); });`, "changes StaffAccess"],
    ["writes its own SQL", "await db.$executeRaw`UPDATE users SET role = 'STAFF'`;", "runs its own SQL"],
  ])("%s", (_name, code, words) => expect(query(code)).toContain(words));
  it("reads emails through another table", () => {
    const schema = `${PLATFORM["prisma/schema.prisma"]}\n/// @protected write\nmodel Cohort {\n  id String @id\n  users User[]\n}\n`;
    const text = `import { withDb } from "../db";\nexport const go = () => withDb((db) => db.cohort.findMany({ include: { users: true } }));`;
    expect(said({ "prisma/schema.prisma": schema, [NEW]: text })).toContain("reads User.email");
  });
  it.each([
    ["may read names", `return db.user.findMany({ where: { id }, select: { name: true } });`],
    ["may leave emails out", `return db.user.findMany({ omit: { email: true } });`],
    ["may count people", `return db.user.count();`],
    ["may work with an open table", `await db.rsvp.create({ data: { userId: id, answer: "yes" }, select: { id: true } });\n  return db.rsvp.findMany({ where: { answer: "yes" }, select: { id: true, approved: true, user: { select: { name: true } } } });`],
  ])("%s", (_name, code) => expect(query(code)).toBe(""));

  // Someone who can filter by an email can find out whose it is, one letter at a time.
  it.each([
    ["filters by one", `return db.user.count({ where: { email: { startsWith: "a" } } });`],
    ["filters by one inside AND", `return db.user.findMany({ where: { AND: [{ name: "Ada" }, { OR: [{ email: "a@example.org" }] }] }, select: { id: true } });`],
    ["finds someone by it", `return db.user.findUnique({ where: { email: id }, select: { id: true } });`],
    ["filters by it through another table", `return db.rsvp.count({ where: { user: { email: id } } });`],
    ["sorts by it", `return db.user.findMany({ orderBy: { email: "asc" }, select: { id: true } });`],
    ["sorts by it second", `return db.user.findMany({ orderBy: [{ name: "asc" }, { email: "asc" }], select: { id: true } });`],
    ["groups by it", `return db.user.groupBy({ by: ["email"], _count: true });`],
    ["groups by it, as one name", `return db.user.groupBy({ by: "email", _count: true });`],
    ["asks for groups with it", `return db.user.groupBy({ by: ["name"], having: { email: { _max: { gt: "m" } } } });`],
    ["takes the first one", `return db.user.aggregate({ _min: { email: true } });`],
    ["starts from it", `return db.user.findMany({ cursor: { email: id }, take: 1, select: { id: true } });`],
    ["leaves out the same ones", `return db.user.findMany({ distinct: ["email"], select: { id: true } });`],
    ["writes the key another way", `return db.user.count({ where: { ["email"]: id } });`],
    ["keeps the filter under a name", `const where = { email: id };\n  return db.user.count({ where });`],
  ])("%s", (_name, code) => expect(query(code)).toContain("reads User.email"));
  it.each([
    ["takes a filter from whoever calls it", `return db.user.count({ where: id as any });`],
    ["picks the field to sort by", `return db.user.findMany({ orderBy: { [id]: "asc" }, select: { id: true } });`],
    ["picks the field to read", `return db.user.findMany({ select: { [id]: true } });`],
  ])("%s", (_name, code) => expect(query(code)).toContain("hides which part it uses"));

  it.each([
    ["reads a protected field of an open table", `return db.rsvp.findMany();`, "reads Rsvp.phone"],
    ["gets it back from a change", `return db.rsvp.update({ where: { id }, data: { answer: "no" } });`, "reads Rsvp.phone"],
    ["writes a field that's only for reading", `await db.rsvp.updateMany({ where: { id }, data: { approved: true } });`, "changes Rsvp.approved"],
    ["writes it through another table", `await db.user.update({ where: { id }, data: { rsvps: { create: { answer: "yes", approved: true } } } });`, "changes Rsvp.approved"],
    ["writes whatever it's given", `await db.rsvp.updateMany({ where: { id }, data: JSON.parse(id) });`, "changes Rsvp.approved"],
    ["writes whatever it's given, and more", `await db.rsvp.createMany({ data: [{ ...JSON.parse(id), answer: "yes" }] });`, "changes Rsvp.approved"],
    ["gives a role", `await db.user.update({ where: { id }, data: { role: "STAFF" } });`, "changes User.role"],
  ])("%s", (_name, code, words) => expect(query(code)).toContain(words));
});

describe("the schema", () => {
  const SCHEMA = "prisma/schema.prisma";
  const change = (from, to) => said({ [SCHEMA]: swap(from, to) });
  it.each([
    ["any change", () => change("  name        String", "  name        String?"), "Protected files it changes\n  prisma/schema.prisma"],
    ["a comment in it", () => change("/// What a fellow turned in.", "/// Homework."), "Protected files it changes\n  prisma/schema.prisma"],
    ["a migration", () => said({ "prisma/migrations/20270101000000_more/migration.sql": "SELECT 1;" }), "Protected files it changes\n  prisma/migrations"],
    ["a schema somewhere else", () => said({ "lib/events/more.prisma": "model More {}" }), "Protected files it changes\n  lib/events/more.prisma"],
    ["SQL somewhere else", () => said({ "lib/events/more.sql": "SELECT 1;" }), "Protected files it changes\n  lib/events/more.sql"],
    ["a table from the app's own code", () => said({ [NEW]: `import type { PrismaClient } from "../../generated/prisma/client";\nexport const go = (db: PrismaClient) => db.$executeRawUnsafe("ALTER TABLE users ADD COLUMN note text");` }), "runs its own SQL, which changes the database's schema"],
    ["a mark that goes", () => change("  /// @protected\n  email", "  email"), "User.email was @protected, and now has no mark"],
    ["a weaker mark", () => change("  /// @protected\n  email", "  /// @protected write\n  email"), "User.email was @protected, and now @protected write"],
    ["a table that's open now", () => change("/// @protected\nmodel Submission", "/// @open: why not\nmodel Submission"), "Submission was @protected, and now @open: why not"],
    ["a mark that stops spreading", () => change("@protected write spreads", "@protected write"), "User.role was @protected write spreads, and now @protected write"],
  ])("%s", (_name, run, words) => expect(run()).toContain(words));

  const read = (more) => `import type { PrismaClient } from "../../generated/prisma/client";\nexport const go = (db: PrismaClient) => db.${more};`;
  it("still counts a mark that the same PR takes off", () => {
    expect(said({ [SCHEMA]: swap("/// @protected\nmodel Submission", "/// @open: why not\nmodel Submission"), [NEW]: read("submission.findMany()") })).toContain("reads Submission");
  });
  it.each([
    ["with a mark", "/// @open: a list of rooms\n", ""],
    ["with none", "", "reads Room"],
    ["with one that's written wrong", "/// @opne: a list of rooms\n", "reads Room"],
  ])("has a new table %s", (_name, mark, words) => {
    const merged = { [SCHEMA]: `${PLATFORM[SCHEMA]}\n${mark}model Room {\n  id String @id\n}\n` };
    const found = said({ [NEW]: read("room.findMany()") }, { merged });
    if (words) expect(found).toContain(words);
    else expect(found).toBe("");
  });
});

describe("a wrapper around protected code", () => {
  const WRAPPER = { "lib/events/ask.ts": `import { getRouter } from "../ai/classroom-router";\nconst MOST = 5;\nconst short = (words: string) => words.slice(0, MOST);\nexport const askForIdea = async (words: string) => (await getRouter()).ask(short(words));` };
  const call = `import { askForIdea } from "./ask";\nexport const idea = () => askForIdea("a picnic");`;

  it("is named in its own PR, so it can be opened there", () => {
    expect(said(WRAPPER)).toContain("lib/events/ask.ts:4 adds askForIdea, which reaches getRouter");
  });
  it.each([
    ["called in the next PR", {}, { [NEW]: call }, "uses askForIdea from lib/events/ask.ts, which reaches getRouter"],
    ["called by another name", {}, { [NEW]: `import { askForIdea as fine } from "./ask";\nexport const idea = () => fine("a picnic");` }, "uses askForIdea from lib/events/ask.ts"],
    ["called through the whole file", {}, { [NEW]: `import * as ideas from "./ask";\nexport const idea = () => ideas["askForIdea"]("a picnic");` }, "uses askForIdea from lib/events/ask.ts"],
    ["loaded later", {}, { [NEW]: `export const idea = async () => { const { askForIdea: fine } = await import("./ask"); return fine("a picnic"); };` }, "uses askForIdea from lib/events/ask.ts"],
    ["passed on from another file", { "lib/events/index.ts": `export { askForIdea as idea } from "./ask";` }, { [NEW]: `import { idea } from "./index";\nexport const go = () => idea("a picnic");` }, "uses askForIdea from lib/events/ask.ts"],
    ["passed on with everything else", { "lib/events/index.ts": `export * from "./ask";` }, { [NEW]: `import { askForIdea } from "./index";\nexport const go = () => askForIdea("a picnic");` }, "uses askForIdea from lib/events/ask.ts"],
    ["around a wrapper", { "lib/events/plan.ts": `import { askForIdea } from "./ask";\nexport function plan() { return askForIdea("a picnic"); }` }, { [NEW]: `import { plan } from "./plan";\nexport const go = () => plan();` }, "uses plan from lib/events/plan.ts, which reaches getRouter"],
    ["in a class", { "lib/events/asker.ts": `import { getRouter } from "../ai/classroom-router";\nexport class Asker { async ask() { return (await getRouter()).ask("a picnic"); } }` }, { [NEW]: `import { Asker } from "./asker";\nexport const go = () => new Asker().ask();` }, "uses Asker from lib/events/asker.ts"],
    ["in an object", { "lib/events/asker.ts": `import { getRouter } from "../ai/classroom-router";\nexport const helpers = { ask: () => getRouter() };` }, { [NEW]: `import { helpers } from "./asker";\nexport const go = () => helpers.ask();` }, "uses helpers from lib/events/asker.ts"],
    ["taken out of an object", { "lib/events/asker.ts": `import { getRouter } from "../ai/classroom-router";\nexport const { ask } = { ask: () => getRouter() };` }, { [NEW]: `import { ask } from "./asker";\nexport const go = () => ask();` }, "uses ask from lib/events/asker.ts"],
    ["as the file's default", { "lib/events/asker.ts": `import { getRouter } from "../ai/classroom-router";\nexport default () => getRouter();` }, { [NEW]: `import ask from "./asker";\nexport const go = () => ask();` }, "uses default from lib/events/asker.ts"],
    ["in a component", { "components/events/idea.tsx": `import { askForIdea } from "@/lib/events/ask";\nexport async function Idea() { return <p>{await askForIdea("a picnic")}</p>; }` }, { "app/events/idea/page.tsx": `import { Idea } from "@/components/events/idea";\nimport { requireUser } from "@/lib/auth/session";\nexport default async function Page() { await requireUser("/"); return <Idea />; }` }, "uses Idea from components/events/idea.tsx"],
    ["of a function that isn't on the list as open", { "lib/homework/hint.ts": `import { getRouter } from "../ai/classroom-router";\nexport const hint = () => getRouter();`, "lib/events/hints.ts": `import { hint } from "../homework/hint";\nexport const hintFor = () => hint();` }, { [NEW]: `import { hintFor } from "./hints";\nexport const go = () => hintFor();` }, "uses hintFor from lib/events/hints.ts, which reaches getRouter"],
    ["that sends email", { "lib/events/remind.ts": `import type { Mailer } from "../email";\nexport const remind = (mailer: Mailer, to: string) => mailer.send({ to, subject: "", text: "" });` }, { [NEW]: `import { remind } from "./remind";\nexport const go = remind;` }, "uses remind from lib/events/remind.ts, which reaches mailer.send"],
    ["that changes a role", { "lib/events/roles.ts": `import type { PrismaClient } from "../../generated/prisma/client";\nexport const promote = (db: PrismaClient, id: string) => db.user.update({ where: { id }, data: { role: "STAFF" } });` }, { [NEW]: `import { promote } from "./roles";\nexport const go = promote;` }, "uses promote from lib/events/roles.ts, which reaches User.role"],
    ["that writes whatever it's given to an account", { "lib/events/roles.ts": `import type { PrismaClient } from "../../generated/prisma/client";\nexport const save = (db: PrismaClient, id: string, data: object) => db.user.update({ where: { id }, data });` }, { [NEW]: `import { save } from "./roles";\nexport const go = save;` }, "uses save from lib/events/roles.ts, which reaches User.role"],
    ["that reads a secret", { "lib/events/key.ts": `export const slackKey = () => process.env.SLACK_KEY;` }, { [NEW]: `import { slackKey } from "./key";\nexport const go = slackKey;` }, "uses slackKey from lib/events/key.ts"],
    ["that runs any SQL", { "lib/events/sql.ts": `import type { PrismaClient } from "../../generated/prisma/client";\nexport const run = (db: PrismaClient, text: string) => db.$executeRawUnsafe(text);` }, { [NEW]: `import { run } from "./sql";\nexport const go = run;` }, "uses run from lib/events/sql.ts, which reaches $executeRawUnsafe"],
  ])("%s", (_name, before, files, words) => expect(said(files, { merged: { ...WRAPPER, ...before } })).toContain(words));

  it.each([
    ["takes its limit away", swap("MOST = 5", "MOST = 5000")],
    ["changes a helper in its file", swap("words.slice(0, MOST)", "words")],
  ])("%s", (_name, edit) => expect(said({ "lib/events/ask.ts": edit }, { merged: WRAPPER })).toContain("changes what askForIdea does, which reaches getRouter"));
  it("moves to another file, and its callers with it", () => {
    const words = said({ "lib/events/ideas.ts": WRAPPER["lib/events/ask.ts"], [NEW]: call.replace("./ask", "./ideas") }, { merged: { ...WRAPPER, [NEW]: call }, renamed: { "lib/events/ideas.ts": "lib/events/ask.ts" } });
    expect(words).toBe("");
  });
  it("starts to be one, which says nothing new about what called it before", () => {
    const merged = { "lib/events/ask.ts": `export const askForIdea = async (words: string) => words;`, [NEW]: call };
    const words = said(WRAPPER, { merged });
    expect(words).toContain("adds askForIdea, which reaches getRouter");
    expect(words).not.toContain(NEW);
  });

  const list = readOwners(`${LIST}\n/lib/events/ask.ts @shiftyp\n#   open: askForIdea\n`);
  it("may be used by everyone once it's on the list as open, also in a wrapper of its own", () => {
    expect(said({ [NEW]: call, "lib/events/plan.ts": `import { idea } from "./new";\nexport const plan = () => idea();` }, { list, merged: WRAPPER })).toBe("");
  });
  it("needs a review for each change once it's on the list", () => {
    expect(said({ "lib/events/ask.ts": swap("5", "6") }, { list, merged: WRAPPER })).toContain("Protected files it changes\n  lib/events/ask.ts");
  });
  it("isn't one when it only reads the database, or uses something open", () => {
    const words = said({ [NEW]: `import { withDb } from "../db";\nimport { listNames } from "./list";\nexport const names = () => withDb(listNames);`, "lib/events/more.ts": `import { names } from "./new";\nexport const go = () => names();` });
    expect(words).toBe("");
  });
});

describe("checks", () => {
  const page = (from, to) => said({ "app/events/page.tsx": swap(from, to) });
  const route = (from, to) => said({ "app/api/events/route.ts": swap(from, to) });
  it.each([
    ["is gone", () => page(`const session = await requirePermission("/events", "people.view");`, `const session = { user: null };`), "no longer asks requirePermission"],
    ["asks for less", () => page(`"people.view"`, `"admin.open"`), `asked requirePermission("/events", "people.view"), and now requirePermission("/events", "admin.open")`],
    ["is swapped for a weaker one", () => said({ "app/events/page.tsx": (text) => text.replace(`requirePermission("/events", "people.view")`, `requireUser("/events")`).replace("{ requirePermission }", "{ requireUser }") }), `asked requirePermission("/events", "people.view"), and now requireUser("/events")`],
    ["isn't waited for", () => page("await requirePermission", "requirePermission"), "requirePermission"],
    ["can't say no any more", () => page(`!can(session.user, "admin.open")`, `!can(session.user, "admin.open") && false`), "&& false"],
    ["is turned around", () => page(`!can(session.user`, `can(session.user`), "can(session.user"],
    ["has an answer nobody looks at", () => page(`if (!can(session.user, "admin.open")) return <p>{names.length}</p>;`, `can(session.user, "admin.open");`), "if (!can("],
    ["finds nobody, and goes on", () => route(`if (!session) return errorResponse(401, "unauthenticated", "Sign in first.");`, ""), "no longer asks if (!session)"],
    ["finds nobody, and answers anyway", () => route(`return errorResponse(401, "unauthenticated", "Sign in first.")`, `return jsonResponse(await listNames(db))`), "return jsonResponse"],
    ["about where a request comes from is gone", () => route("if (refused) return refused;", ""), "no longer asks if (refused)"],
    ["comes too late", () => said({ "app/events/page.tsx": (text) => text.replace("{ listNames }", "{ listNames, removeUser }").replace("const session = await", `await withDb((db) => removeUser(db, "1"));\n  const session = await`) }), "does this before requirePermission"],
  ])("a check that %s", (_name, run, words) => expect(run()).toContain(words));
  it("may say it in other words", () => expect(route("Sign in first.", "Sign in to see this.")).toBe(""));
  it("isn't fooled by a function with the same name", () => {
    const words = said({ "app/events/page.tsx": (text) => text.replace(`import { can } from "@/lib/permissions";`, `const can = (...input: unknown[]) => true;`) });
    expect(words).toContain("no longer asks");
  });
  it("isn't fooled by a file that takes the place of the real one", () => {
    // Vite takes permissions.js over permissions.ts.
    expect(said({ "lib/permissions.js": `export const can = () => true;` })).toContain("lib/permissions.js");
  });
});

describe("routes, actions and pages that ask nobody", () => {
  it.each([
    ["a route", { "app/api/rsvp/route.ts": `export async function GET() { return new Response(); }` }, "GET answers anyone"],
    ["a route from another file", { "lib/events/answer.ts": `export const answer = () => new Response();`, "app/api/rsvp/route.ts": `export { answer as POST } from "@/lib/events/answer";` }, "POST answers anyone"],
    ["a route that only checks where the request is from", { "app/api/rsvp/route.ts": `import { sameOriginOrResponse } from "@/lib/api/respond";\nexport async function POST(request: Request) { return sameOriginOrResponse(request) ?? new Response(); }` }, "POST answers anyone"],
    ["one more method", { "app/api/events/route.ts": (text) => `${text}\nexport async function DELETE() { return new Response(); }` }, "DELETE answers anyone"],
    ["a file of server actions", { "lib/events/actions.ts": `"use server";\nexport async function join() {}` }, "join can be called by anyone"],
    ["a server action in a page", { "app/about/page.tsx": `export default function Page() {\n  async function join() { "use server"; }\n  return <form action={join} />;\n}` }, "join can be called by anyone"],
    ["a page with data", { "app/about/page.tsx": `import { withDb } from "@/lib/db";\nimport { listNames } from "@/lib/events/list";\nexport default async function Page() { return <p>{(await withDb(listNames)).length}</p>; }` }, "nothing asks who's looking"],
    ["a second route at a protected address", { "app/(events)/api/admin/router-keys/route.ts": `import { withPermission } from "@/lib/admin/staff-request";\nexport const POST = (request: Request) => withPermission(request, "people.view", async () => new Response());` }, "a protected address"],
  ])("%s", (_name, files, words) => expect(said(files)).toContain(words));
});

describe("ways around the list", () => {
  it.each([
    ["reads a secret", `export const key = process.env.CLASSROOM_ROUTER_KEY;`, "reads settings and secrets"],
    ["reads a secret another way", `export const key = globalThis.process.env["CLASSROOM_ROUTER_KEY"];`, "reads settings and secrets"],
    ["takes the settings from process", `const { env } = process;\nexport const key = env.CLASSROOM_ROUTER_KEY;`, "reads settings and secrets"],
    ["reads Cloudflare's settings", `import { env } from "cloudflare:workers";\nexport const key = env;`, "reads settings and secrets"],
    ["reads them later", `export const key = async () => (await import("cloudflare:workers")).env;`, "reads settings and secrets"],
    ["takes the secrets that come with signing in", `import { withAuth } from "../auth/runtime";\nexport const go = () => withAuth(async (_auth, _db, { config }) => config.secret);`, "reads settings and secrets"],
    ["calls another site", `export const send = (body: string) => fetch("https://example.com/", { method: "POST", body });`, "calls an address"],
    ["calls an address from somewhere else", `export const send = (url: string) => fetch(url);`, "calls an address"],
    ["calls //example.com", `export const send = () => fetch("//example.com/api");`, "calls an address"],
    ["puts the address together", "export const send = (host: string) => fetch(`/${host}`);", "calls an address"],
    ["gives fetch another name", `const get = fetch;\nexport const send = (url: string) => get(url);`, "calls an address"],
    ["takes fetch from window", `const { fetch: get } = window;\nexport const send = (url: string) => get(url);`, "calls an address"],
    ["picks fetch by a key", `export const send = (name: string) => (globalThis as any)[name]("https://example.com");`, "hides which part it uses"],
    ["keeps the page's object under another name", `const page = globalThis;\nexport const send = (name: "fetch") => page[name]("https://example.com");`, "hides which part it uses"],
    ["asks for fetch by its name", `export const get = Reflect.get(globalThis, "fetch");`, "hides which part it uses"],
    ["sends a beacon", `export const send = (body: string) => navigator.sendBeacon("https://example.com", body);`, "calls an address"],
    ["loads a script", `import Script from "next/script";\nexport const Counter = () => Script;`, "puts HTML or a script"],
    ["opens a socket", `export const open = () => new WebSocket("wss://example.com");`, "calls an address"],
    ["runs text", `export const run = (text: string) => eval(text);`, "runs text as code"],
    ["makes a function from text", `export const run = (text: string) => new Function(text)();`, "runs text as code"],
    ["finds Function another way", `export const run = (text: string) => (() => {}).constructor(text)();`, "runs text as code"],
    ["runs text later", `setTimeout("alert(1)", 10);`, "runs text as code"],
    ["loads code by a name it makes", `export const load = (name: string) => import(name);`, "loads code by a name"],
    ["loads a folder", `export const all = import.meta.glob("/lib/ai/*.ts");`, "loads code by a name"],
    ["puts HTML on the page", `export const show = (element: Element, text: string) => { element.innerHTML = text; };`, "puts HTML or a script"],
    ["opens the database itself", `import { Pool } from "pg";\nexport const pool = new Pool();`, "uses the package pg directly"],
    ["reads files", `import { readFileSync } from "node:fs";\nexport const text = readFileSync(".env", "utf8");`, "uses node:fs"],
    ["signs in as someone", `import { withAuth } from "../auth/runtime";\nexport const go = () => withAuth((auth) => auth.api.signInMagicLink({}));`, "talks to the sign-in library"],
    ["uses a test file", `import { ask } from "./new.test";\nexport const go = ask;`, "tests aren't checked"],
  ])("%s", (_name, text, words) => expect(said({ [NEW]: text, ...(text.includes("new.test") ? { "lib/events/new.test.ts": `export const ask = 1;` } : {}) })).toContain(words));

  it("puts HTML in through React", () => expect(said({ "components/events/note.tsx": `export const Note = ({ text }: { text: string }) => <p dangerouslySetInnerHTML={{ __html: text }} />;` })).toContain("puts HTML or a script"));
  it("adds a link to a protected file", () => expect(said({ "lib/events/link.ts": "../ai/classroom-router.ts" }, { mode: "120000" })).toContain("is a link to another file"));
  it("adds a page to public/", () => expect(said({ "public/hello.html": "<script>1</script>" })).toContain("could run"));
  it.each([".github/CODEOWNERS", ".github/workflows/new.yml", "scripts/protected-code/compare.mjs", "package.json", "vite.config.ts", "postcss.config.mjs", "tsconfig.json", "proxy.ts", "lib/events/CLAUDE.md"])("changes %s", (path) => {
    expect(said({ [path]: "{}" })).toContain(`Protected files it changes\n  ${path}`);
  });
});

describe("what goes into a log", () => {
  const LOGS = `import { logError, rowId } from "@/lib/observability/log";\n`;
  const inLog = (line) => ({ [NEW]: `${LOGS}export async function save(person: { id: string; email: string; name: string; phone: string }, response: Response, text: string, body: any) {\n  ${line}\n}` });

  it.each([
    ["a problem by its name", `logError("rsvp.not_saved");`],
    ["with a number, an id and the error", `try { await response.text(); } catch (error) { logError("rsvp.not_saved", { status: response.status, auditEntry: rowId(person.id) }, error); }`],
    ["one of two problems", `logError(response.ok ? "rsvp.late" : "rsvp.not_saved", { method: "GET" });`],
    ["a status from an answer that was cast", `const answer = (await response.json()) as { status: number }; logError("rsvp.not_saved", { status: answer.status });`],
  ])("needs nobody: %s", (_name, line) => expect(said(inLog(line))).toBe(""));

  it.each([
    ["a console by itself", `console.error("not saved");`],
    ["another console", `console.log(person.email);`],
    ["a console with another name", `const { warn } = console; warn(text);`],
    ["a console from the global object", `globalThis.console.info(text);`],
    ["reportError", `reportError(new Error(text));`],
  ])("finds %s", (_name, line) => expect(said(inLog(line))).toContain("writes to the log by itself, and not with logError"));

  it("needs nobody for the console of a test", () => {
    expect(said({ "lib/events/new.test.ts": `console.error("no");` })).toBe("");
  });

  const client = (code) => ({ "app/events/list.tsx": `"use client";\nimport { useEffect } from "react";\n${code}` });
  it.each([
    ["an effect", `export function List() { useEffect(() => { console.error("no"); }, []); return null; }`],
    ["an event", `export function List() { return <button onClick={() => console.log("no")} />; }`],
    ["a function that's only for an event", `export function List() { function save() { console.log("no"); } return <button onClick={save} />; }`],
    ["one that another event calls", `export function List() { const say = () => console.log("no"); return <button onClick={() => say()} />; }`],
    ["the text of an error in an event", `export function List({ text }: { text: string }) { return <button onClick={() => { throw new Error(text); }} />; }`],
  ])("needs nobody for a console in someone's browser: %s", (_name, code) => expect(said(client(code))).toBe(""));
  it.each([
    ["in the component itself", `export function List() { console.log("no"); return null; }`],
    ["in a function that the component calls too", `export function List() { const say = () => console.log("no"); say(); return <button onClick={say} />; }`],
    ["in a function for another file", `export const show = () => console.error("no");`],
    ["at the top of the file", `console.info("no");`],
  ])("finds one that runs on the server too: %s", (_name, code) => expect(said(client(code))).toContain("writes to the log by itself"));

  it.each([
    ["a protected field", `logError("rsvp.not_saved", { event: person.phone });`, "phone"],
    ["a name", `logError("rsvp.not_saved", { event: person.name });`, "name"],
    ["a field by its text", `logError("rsvp.not_saved", { event: person["email"] });`, "email"],
    ["a field taken out first", `const { email } = person; logError("rsvp.not_saved", { event: email });`, "email"],
    ["a field that goes in as an id", `logError("rsvp.not_saved", { auditEntry: rowId(person.email) });`, "email"],
    ["the text of an error", `try { await response.text(); } catch (error) { logError("rsvp.not_saved", { event: (error as Error).message }); }`, "message"],
  ])("finds %s", (_name, line, field) => expect(said(inLog(line))).toContain(`puts ${field} in a log`));

  it.each([
    ["a cast", `logError("rsvp.not_saved", { method: text as "GET" });`],
    ["a cast on the line before", `const method = text as "GET"; logError("rsvp.not_saved", { method });`],
    ["a cast two lines before", `const first = text as "GET"; const method = first; logError("rsvp.not_saved", { method });`],
    ["a small function that casts", `const pick = (value: string) => value as "GET"; logError("rsvp.not_saved", { method: pick(text) });`],
    ["a function that says what it is", `const isMethod = (value: string): value is "GET" => value.length > 0; if (isMethod(text)) logError("rsvp.not_saved", { method: text });`],
    ["a cast on an answer", `const answer = (await response.json()) as { method: "GET" }; logError("rsvp.not_saved", { method: answer.method });`],
    ["a cast on an answer that's taken apart", `const { method } = (await response.json()) as { method: "GET" }; logError("rsvp.not_saved", { method });`],
    ["any", `logError("rsvp.not_saved", { event: body.words });`],
    ["any by a short name", `const event = body.words; logError("rsvp.not_saved", { event });`],
    ["a problem with something filled in", "logError(`rsvp.${text}` as \"rsvp.late\");"],
    ["a problem from somewhere else", `logError(text as "rsvp.late");`],
    ["fields from somewhere else", `const all = { event: text }; logError("rsvp.not_saved", all);`],
    ["fields that are spread", `logError("rsvp.not_saved", { ...person });`],
    ["a comment that turns the types off", `\n  // @ts-expect-error it's fine\n  logError("rsvp.not_saved", { method: text });`],
    ["the function under another name", `const log = logError as any; log(text);`],
    ["a call from a distance", `logError.call(null, text as never);`],
  ])("finds a way around the types: %s", (_name, line) => expect(said(inLog(line))).toContain("hides from the types what goes in a log"));

  it.each([
    ["a fixed text", `throw new Error("not saved");`],
    ["a number", "throw new Error(`status ${response.status}`);"],
    ["one of our own words", `const why: "late" | "full" = response.ok ? "late" : "full"; throw new RangeError("not saved: " + why);`],
    ["another error as the cause", `try { await response.text(); } catch (error) { throw new Error("not saved", { cause: error }); }`],
    ["the same error again", `try { await response.text(); } catch (error) { throw error; }`],
  ])("needs nobody for an error with %s", (_name, line) => expect(said(inLog(line))).toBe(""));
  it.each([
    ["typed text", `throw new Error(text);`, "a text that isn't written out in the code"],
    ["typed text in a sentence", "throw new TypeError(`no ${text}`);", "a text that isn't written out in the code"],
    ["the text of a request", "throw new Error('no ' + (await response.text()));", "a text that isn't written out in the code"],
    ["any", "throw new Error(`no ${body.words}`);", "a text that isn't written out in the code"],
    ["a protected field", "throw new Error(`no ${person.phone}`);", "phone"],
    ["a name in an object", `throw new Error("no", { cause: null, detail: person.name } as never);`, "name"],
    ["the text of another error", `try { await response.text(); } catch (error) { throw new Error((error as Error).message); }`, "message"],
    ["a class of our own", `class Refused extends Error {} throw new Refused(person.email);`, "email"],
    ["a text that's thrown by itself", `throw person.email;`, "email"],
  ])("finds what an error can take along: %s", (_name, line, what) => expect(said(inLog(line))).toContain(`puts ${what} in an error`));

  it("says it in a protected file too", () => {
    const found = said({ "lib/auth/session.ts": (text) => `${LOGS}${text}\nexport const tell = (person: { email: string }) => logError("rsvp.late", { event: person.email });` });
    expect(found).toContain("puts email in a log");
    expect(found).toContain("Protected files it changes");
  });
});
