import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { compare } from "./compare.mjs";
import { readOwners } from "./owners.mjs";
import { inTerminal } from "./words.mjs";

// The real list, on a small made-up platform with the same names. Each case is a PR that
// someone could open, and most of them try to get around the check.
const owners = readOwners(readFileSync(".github/CODEOWNERS", "utf8"));

const PLATFORM = {
  "prisma/schema.prisma": `
model User {
  id          String @id
  name        String
  email       String
  staffAccess StaffAccess?
  submissions Submission[]
}
model StaffAccess {
  userId String @id
  user   User @relation(fields: [userId], references: [id])
}
model Submission {
  id     String @id
  userId String
  user   User @relation(fields: [userId], references: [id])
}
`,
  "lib/db.ts": `import { PrismaClient } from "../generated/prisma/client";
export async function withDb<T>(fn: (db: PrismaClient) => Promise<T>): Promise<T> { return fn(new PrismaClient()); }
export const resolveDatabaseUrl = async () => "";`,
  "lib/env.ts": `export const readRuntimeEnv = async (): Promise<Record<string, unknown>> => ({});`,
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

/** What the check says about a PR that writes these files. Null deletes one, and a function changes one. */
function said(files, { mode = "100644", renamed = {} } = {}) {
  const base = new Map(Object.entries(PLATFORM));
  const head = new Map(base);
  const changes = Object.entries(files).map(([path, next]) => {
    const text = typeof next === "function" ? next(base.get(path)) : next;
    if (typeof next === "function") expect(text, `the edit of ${path} did nothing`).not.toBe(base.get(path));
    if (text === null) head.delete(path);
    else head.set(path, text);
    return { path: text === null ? null : path, from: renamed[path] ?? (base.has(path) ? path : null), mode };
  });
  for (const from of Object.values(renamed)) head.delete(from);
  return inTerminal(compare(ts, { base, head, changes, owners }));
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
    PLATFORM[file] = `import { saveLimit } from "../ai/router-limits";\nexport const lower = () => saveLimit("events", 5);`;
    expect(said({ [file]: swap("5", "5000") })).toContain("changes how it uses saveLimit");
    delete PLATFORM[file];
  });
  it("by its address, in the browser of someone on staff", () => expect(said({ [NEW]: `export const go = () => fetch("/api/admin/router-keys", { method: "POST" });` })).toContain("calls /api/admin"));
  it("after a protected file moved out", () => expect(said({ "lib/events/router.ts": PLATFORM["lib/ai/classroom-router.ts"] }, { renamed: { "lib/events/router.ts": "lib/ai/classroom-router.ts" } })).toContain("lib/ai/classroom-router.ts"));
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
    const schema = `${PLATFORM["prisma/schema.prisma"]}\nmodel Cohort {\n  id String @id\n  users User[]\n}\n`;
    const text = `import { withDb } from "../db";\nexport const go = () => withDb((db) => db.cohort.findMany({ include: { users: true } }));`;
    expect(said({ "prisma/schema.prisma": schema, [NEW]: text })).toContain("reads User.email");
  });
  it("may read names", () => expect(query(`return db.user.findMany({ where: { id }, select: { name: true } });`)).toBe(""));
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
