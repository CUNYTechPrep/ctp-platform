// emailPerson() against the local Postgres. Its own people, and no email: the mailer here only listens.
import "dotenv/config";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { createMemoryStore } from "../auth/rate-limit";
import { readSent } from "../dev-sent";
import { createAdapter } from "../db";
import { MailerError, type MailMessage } from "../email";
import { A_DAY, checkedEmail, emailPerson, MOST, type PersonEmail } from "./person";

const db = new PrismaClient({ adapter: createAdapter(process.env.DATABASE_URL!) });
const TAG = `email-person-${Date.now()}`;
// Far ahead, so nothing another test wrote is in these 24 hours.
const NOW = new Date("2091-03-04T15:00:00Z");
const LIVE = { EMAIL_FROM: "no-reply@platform.example", BETTER_AUTH_URL: "https://platform.example" };
const HELLO = { subject: "You're in for demo night", text: "Your RSVP is in.\n\nSee you there." };

let people = 0;
const person = (data: object = {}) => db.user.create({ data: { name: "Ana", email: `${TAG}-${(people += 1)}@ctp-people.org`, role: "MENTOR", ...data }, select: { id: true, email: true } });
const send = vi.fn<(message: MailMessage) => Promise<void>>();
const go = (email: PersonEmail, more: object = {}) => emailPerson(db as never, email, { env: LIVE, mailer: { send }, now: NOW, ...more });

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  send.mockReset().mockResolvedValue();
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
const clean = async () => {
  await db.event.deleteMany({ where: { name: "core.email.requested", occurredAt: { gt: new Date("2091-01-01") } } });
  await db.cohort.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
};
afterEach(async () => {
  expect(JSON.stringify(logged.mock.calls)).not.toMatch(/@|RSVP/);
  vi.restoreAllMocks();
  await clean();
});
afterAll(() => db.$disconnect());

describe("an email to a person", () => {
  it("goes to their address, which never comes back", async () => {
    const ana = await person();
    const result = await go({ userId: ana.id, ...HELLO, path: "/me/badges" });
    expect(result).toEqual({ sent: true });
    const [message] = send.mock.calls[0]!;
    expect(message).toMatchObject({ to: ana.email, subject: HELLO.subject });
    for (const words of ["Your RSVP is in.\n\nSee you there.\n\nhttps://", "https://platform.example/me/badges", "because you have an account"]) expect(message.text).toContain(words);
    expect(message.html).toContain('href="https://platform.example/me/badges"');
  });

  it("is plain text, also in the HTML", async () => {
    const ana = await person();
    await go({ userId: ana.id, subject: "Hello", text: "<b>one</b>\n\ntwo" });
    const [message] = send.mock.calls[0]!;
    expect(message.text).toContain("<b>one</b>\n\ntwo");
    expect(message.html).toContain("<p>&lt;b&gt;one&lt;/b&gt;</p><p>two</p>");
    expect(message.html).not.toContain("<a ");
  });

  it("goes to nobody who isn't here, and doesn't say why", async () => {
    const cohort = await db.cohort.create({ data: { slug: TAG, name: TAG, startsOn: new Date("2091-01-01"), endsOn: new Date("2091-12-31") } as never });
    const place = { create: { cohortId: cohort.id, role: "FELLOW" as const, droppedAt: new Date("2091-02-01") } };
    const gone = [await person({ status: "CLOSED" }), await person({ status: "SUSPENDED" }), await person({ role: null }), await person({ role: "FELLOW", cohortMemberships: place })];
    for (const { id } of [...gone, { id: "nobody" }, { id: { not: "x" } as never }]) expect(await go({ userId: id, ...HELLO })).toEqual({ sent: false, why: "nobody" });
    expect(send).not.toHaveBeenCalled();
    // Dropped, and here as an alum.
    const alum = await person({ role: "FELLOW", extraRoles: ["ALUMNI"], cohortMemberships: place });
    expect(await go({ userId: alum.id, ...HELLO })).toEqual({ sent: true });
  });

  it("doesn't go to a made-up person", async () => {
    for (const domain of ["example.com", "ctp-test.example", "a.test"]) {
      const { id } = await db.user.create({ data: { name: "Ana", email: `${TAG}-made-up@${domain}`, role: "MENTOR" } });
      expect(await go({ userId: id, ...HELLO }), domain).toEqual({ sent: false, why: "nobody" });
    }
  });

  it("stops at the limit for one person, and goes on the next day", async () => {
    const [ana, ben] = [await person(), await person()];
    for (let at = 0; at < A_DAY.person; at += 1) expect(await go({ userId: ana.id, ...HELLO })).toEqual({ sent: true });
    expect(await go({ userId: ana.id, ...HELLO })).toEqual({ sent: false, why: "too many" });
    expect(await go({ userId: ben.id, ...HELLO })).toEqual({ sent: true });
    expect(await go({ userId: ana.id, ...HELLO }, { now: new Date(NOW.getTime() + 25 * 60 * 60 * 1000) })).toEqual({ sent: true });
    expect(send).toHaveBeenCalledTimes(A_DAY.person + 2);
  });

  it("stops at the limit for everyone together", async () => {
    const ana = await person();
    await db.event.createMany({ data: Array.from({ length: A_DAY.everyone }, (_, at) => ({ name: "core.email.requested", module: "core", subjectType: "user", subjectId: `${TAG}-${at}`, occurredAt: NOW })) });
    expect(await go({ userId: ana.id, ...HELLO })).toEqual({ sent: false, why: "too many" });
  });

  it("keeps to both limits when many are asked for at once", async () => {
    const ana = await person();
    const results = await Promise.all(Array.from({ length: 10 }, () => go({ userId: ana.id, ...HELLO })));
    expect(results.filter(({ sent }) => sent)).toHaveLength(A_DAY.person);
    expect(send).toHaveBeenCalledTimes(A_DAY.person);
    // Three are left for everyone.
    const counted = await db.event.count({ where: { name: "core.email.requested", occurredAt: { gt: new Date(NOW.getTime() - 24 * 60 * 60 * 1000) } } });
    await db.event.createMany({ data: Array.from({ length: A_DAY.everyone - counted - 3 }, (_, at) => ({ name: "core.email.requested", module: "core", subjectType: "user", subjectId: `${TAG}-${at}`, occurredAt: NOW })) });
    const others = await Promise.all(Array.from({ length: 10 }, () => person()));
    const more = await Promise.all(others.map(({ id }) => go({ userId: id, ...HELLO })));
    expect(more.filter(({ sent }) => sent)).toHaveLength(3);
    expect(send).toHaveBeenCalledTimes(A_DAY.person + 3);
  });

  it("doesn't break anything when the email service says no, or the database is away", async () => {
    const ana = await person();
    send.mockRejectedValue(new MailerError("undeliverable", "E_RECIPIENT_SUPPRESSED"));
    expect(await go({ userId: ana.id, ...HELLO })).toEqual({ sent: false, why: "email" });
    expect(logged.mock.calls[0]).toEqual([expect.objectContaining({ problem: "email.person.not_sent", failure: "undeliverable", code: "E_RECIPIENT_SUPPRESSED" })]);
    const away = { user: { findFirst: () => Promise.reject(new Error(`no ${ana.email}`)) } };
    expect(await emailPerson(away as never, { userId: ana.id, ...HELLO }, { env: LIVE, mailer: { send }, now: NOW })).toEqual({ sent: false, why: "email" });
  });

  it("is off where email isn't set up", async () => {
    const ana = await person();
    expect(await go({ userId: ana.id, ...HELLO }, { env: { ...LIVE, EMAIL_FROM: "" } })).toEqual({ sent: false, why: "off" });
  });

  it("only gets kept on your own computer", async () => {
    const [ana, store] = [await person(), createMemoryStore()];
    expect(await go({ userId: ana.id, ...HELLO }, { env: { ...LIVE, DEV_OUTBOX: "1" }, store })).toEqual({ sent: true });
    expect(await readSent(store, "email")).toEqual([]);
    const here = { BETTER_AUTH_URL: "http://localhost:8787", DATABASE_URL: "postgresql://a:b@localhost:5432/c" };
    expect(await go({ userId: ana.id, ...HELLO }, { env: { ...LIVE, ...here, DEV_OUTBOX: "1" }, store })).toEqual({ sent: true });
    expect(send).not.toHaveBeenCalled();
    expect(await readSent(store, "email")).toEqual([expect.objectContaining({ to: ana.email, subject: HELLO.subject })]);
  });
});

describe("what an email may say", () => {
  it.each([
    ["no subject", { ...HELLO, subject: " " }],
    ["a subject with two lines", { ...HELLO, subject: "Hello\r\nBcc: someone" }],
    ["a long subject", { ...HELLO, subject: "a".repeat(MOST.subject + 1) }],
    ["no text", { ...HELLO, text: "" }],
    ["a long text", { ...HELLO, text: "a ".repeat(MOST.text) }],
    ["an email address", { ...HELLO, text: "Write to ana@example.com" }],
    ["a link", { ...HELLO, text: "See https://example.org" }],
    ...["www.example.org", "example.org", "example.org/login", "(Example.ORG).", "sub.example.museum", "example.org:8080", "example.js/login", "mailto:someone", "192.0.2.7", "example\u3002org", "exam\u00adple.\u200borg", "ｅxample．org", "bücher.example", "example.xn--p1ai", "done.See"].map((text) => [`a web address: ${JSON.stringify(text)}`, { ...HELLO, text: `Look at ${text} today` }] as [string, PersonEmail]),
    ["a web address in the subject", { ...HELLO, subject: "See example.org" }],
    ["a page of another site", { ...HELLO, path: "https://example.org" }],
    ["a page of another site without saying so", { ...HELLO, path: "//example.org" }],
    ["an address that isn't a page", { ...HELLO, path: "/api/me" }],
    ["a page with something after it", { ...HELLO, path: "/me?to=x" }],
  ] as [string, Omit<PersonEmail, "userId">][])("not with %s", (_name, email) => expect(checkedEmail(email, "https://platform.example")).toBeNull());

  it.each(["See you at 5 p.m. on May 15.", "Bring a laptop, e.g. with Node.js 22.19. It's $3.50.", "Open index.html, then notes.pdf.", "Wait... what? Yes/no.", "It's in C12, Spring. Come by."])("but with %s", (text) => {
    expect(checkedEmail({ ...HELLO, text }, "https://platform.example")).not.toBeNull();
  });
});
