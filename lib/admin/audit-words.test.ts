import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { AUDIT_ACTIONS, AUDIT_KINDS, auditTime, toAuditEntry, type AuditNames, type AuditRow } from "./audit-words";

const names: AuditNames = {
  people: new Map([["staff", "Carlos Benitez"], ["ana", "Ana Lima"]]),
  invitations: new Map([["invite", "new@example.com"]]),
  items: new Map([["item", "The longest name (week 1)"]]),
  sections: new Map([["tue", "Tuesday (C12)"]]),
  cohorts: new Map([["spring", "C12"]]),
  organizations: new Map(),
  keys: new Map([["1a2b3c4d", "Ana Lima"]]),
  outcomes: new Map([["yes", "happened"], ["no", "refused"]]),
  asked: new Map([["yes", new Date("2026-12-26T20:04:00Z")]]),
};
const row = (action: string, metadata: unknown = null, more: Partial<AuditRow> = {}): AuditRow => ({ id: "entry", actorId: "staff", action, targetType: "user", targetId: "ana", metadata, createdAt: new Date("2026-12-26T20:05:00Z"), ...more });
const read = (entry: AuditRow) => {
  const { parts, details, outcome } = toAuditEntry(entry, names);
  return { says: parts.map((part) => (typeof part === "string" ? part : part.name)).join(""), details: details.map(({ label, value }) => `${label}: ${value}`), outcome };
};
const says = (entry: AuditRow) => read(entry).says;

describe("an entry in words", () => {
  it("says who did what to whom, with the old and the new", () => {
    expect(read(row("user.roles_changed", { from: ["MENTOR"], to: ["ALUMNI", "MENTOR"], source: "admin" }))).toEqual({ says: "Carlos Benitez changed the roles of Ana Lima", details: ["Before: Mentor", "After: Alumni and Mentor"], outcome: null });
    expect(read(row("badge.given", { badge: "LEVEL", from: "FE1", to: "FE2" }))).toMatchObject({ says: "Carlos Benitez moved Ana Lima up a level", details: ["Before: FE1", "After: FE2"] });
    expect(says(row("badge.taken_away", { badge: "DEVOPS" }))).toBe("Carlos Benitez took the DevOps badge from Ana Lima");
    expect(read(row("user.placed", { role: "FELLOW", cohortId: "spring", organizationId: "old" })).details).toEqual(["Cohort: C12", "Organization: One that's gone", "As: Fellow"]);
    expect(read(row("excuse.declined", { itemId: "item", from: "APPROVED", to: "DECLINED" }))).toMatchObject({ says: "Carlos Benitez didn't excuse Ana Lima from homework", details: ["Homework: The longest name (week 1)", "Before: Excused"] });
    expect(read(row("excuse.old_work", { sectionId: "gone", week: 8, count: 17, refused: 2 }))).toMatchObject({ says: "Carlos Benitez excused Ana Lima from what was due before they joined", details: ["Section: One that's gone", "They joined in: Week 8", "Pieces: 17", "Got a no before: 2"] });
    expect(says(row("invitation.created", { role: "FELLOW", email: "new@example.com" }, { targetType: "invitation", targetId: "gone" }))).toBe("Carlos Benitez invited new@example.com");
    expect(says(row("user.role_changed", { from: null, to: "FELLOW", source: "invitation" }, { actorId: "ana" }))).toBe("Ana Lima got their role by signing in");
    expect(says(row("user.sample_picked", { sample: "maya.okafor@example.com" }, { actorId: "ana" }))).toBe("Ana Lima became Maya Okafor, a made-up person on staging");
    // Records from when an account without a role was a guest.
    expect(read(row("user.role_changed", { from: "GUEST", to: "FELLOW", source: "invitation" }, { actorId: "ana" })).details).toContain("After: Fellow");
  });

  it("says what happened to a cohort, and to the people in it", () => {
    const cohort = { targetType: "cohort", targetId: "spring" };
    const spring = { name: "C12", startsOn: "2027-01-25", endsOn: null };
    expect(read(row("cohort.changed", { cohortId: "spring", from: { ...spring, startsOn: null }, to: spring }, cohort))).toMatchObject({ says: "Carlos Benitez changed the cohort C12", details: ["Before: C12, No dates yet", "After: C12, From Jan 25, 2027"] });
    expect(read(row("cohort.finished", { cohortId: "spring", people: 12, keys: 9 }, cohort))).toMatchObject({ says: "Carlos Benitez made the fellows of C12 alumni", details: ["How many: 12", "Router keys paused: 9"] });
    expect(read(row("cohort.keys_paused", { cohortId: "spring", keys: 2 }, cohort))).toMatchObject({ says: "Carlos Benitez paused router keys of alumni of C12", details: ["Router keys paused: 2"] });
    expect(read(row("cohort.track_changed", { cohortId: "spring", from: null, to: "DATA_SCIENCE" }))).toMatchObject({ says: "Carlos Benitez changed the track of Ana Lima", details: ["Before: None", "After: Data science", "Cohort: C12"] });
    expect(read(row("cohort.dropped", { cohortId: "spring", keys: 1 }))).toMatchObject({ says: "Carlos Benitez dropped Ana Lima from a cohort", details: ["Cohort: C12", "Router keys paused: 1"] });
    expect(says(row("cohort.drop_undone", { cohortId: "spring" }))).toBe("Carlos Benitez took back that Ana Lima was dropped");
    expect(read(row("cohort.partner_removed", { cohortId: "gone" })).details).toEqual(["Cohort: One that's gone"]);
  });

  it("names the platform, a script or an account that's gone", () => {
    expect(says(row("homework.imported", { version: 2 }, { actorId: null, targetType: "homework_item", targetId: "item" }))).toBe("The homework import saved a draft of The longest name (week 1)");
    expect(says(row("section.member_added", { sectionId: "tue", role: "TA" }, { actorId: null, targetType: "github_login", targetId: "ana-codes" }))).toBe("The sections script put ana-codes (on GitHub, without an account then) in a section");
    expect(says(row("badge.given", { badge: "TPM" }, { actorId: null, targetId: "closed" }))).toBe("The platform or someone whose account is gone gave someone whose account is gone the TPM badge");
    expect(read(row("badge.given", { badge: "DEVOPS", team: "Night Owls", sprint: 2 }, { actorId: null })).details).toEqual(["Team: Night Owls", "Sprint: 2"]);
    expect(read(row("badge.given", { badge: "DEVOPS", team: "Night Owls", sprint: 2, met: false })).details).toEqual(["Team: Night Owls", "Sprint: 2", "What the role asks for: Not all of it was met"]);
    expect(says(row("badge.not_given", { badge: "TPM", team: "Night Owls", sprint: 2 }))).toBe("Carlos Benitez decided that a sprint doesn't give Ana Lima the TPM badge");
    const shared = { shared: "Campus", tracks: ["WEB_DEV"], from: { name: "Campus", about: "One map", teams: ["Larks", "Owls"] }, to: { name: "Campus", about: "One map", teams: [] } };
    expect(read(row("team.shared_changed", shared, { targetType: "shared_project", targetId: "x" }))).toMatchObject({ details: ["Before: Campus (Larks and Owls): One map", "After: Campus (no teams): One map"] });
  });

  it("says what came of something that was asked of the router", () => {
    const key = { targetType: "router_key", targetId: "1a2b3c4d" };
    const ask = (id: string) => read(row("router_key.change_asked", { routerId: "1a2b3c4d", state: "off" }, { ...key, id }));
    expect(ask("yes")).toEqual({ says: "Carlos Benitez asked the router to turn off the key 1a2b3c4d for good", details: ["Whose key it is now: Ana Lima"], outcome: "happened" });
    expect([ask("no").outcome, ask("lost").outcome]).toEqual(["refused", "unknown"]);
    // New ones say when it was asked. Older ones have only the id.
    expect(read(row("router_key.paused", { routerId: "1a2b3c4d", state: "paused", asked: "yes" }, key))).toEqual({ says: "Carlos Benitez paused the key 1a2b3c4d", details: ["Whose key it is now: Ana Lima", "Asked: Dec 26, 2026, 3:04 PM"], outcome: null });
    expect(read(row("router_key.paused", { routerId: "1a2b3c4d" }, key)).details).toEqual(["Whose key it is now: Ana Lima"]);
    expect(read(row("router_key.created", { kind: "CODE", name: "code-1a2b3c4d", lastDay: "2027-05-15", routerId: "1a2b3c4d", expires: "2027-05-16T04:00:00Z" })).details).toEqual(["Kind: Coding", "Key's name: code-1a2b3c4d", "Key's id: 1a2b3c4d", "Last day: May 15, 2027"]);
    expect(read(row("router_key.created", { kind: "CODE", own: true, label: "Work laptop, new" })).details).toContain("Called: Work laptop, new");
    for (const [limits, says] of [["shared", "Limits: Shared with the other keys"], ["own", "Limits: Its own"]]) expect(read(row("router_key.create_asked", { kind: "CODE", limits })).details).toContain(says);
    for (const label of ["sk-made-up", "a\nb", "x".repeat(31)]) expect(read(row("router_key.created", { kind: "CODE", own: true, label })).details.join()).not.toContain("Called");
    expect(read(row("router_key.create_asked", { kind: "MODELS", name: "models-1", lastDay: null }, { id: "no" }))).toMatchObject({ details: ["Kind: Models", "Key's name: models-1", "Last day: None"], outcome: "refused" });
    expect(read(row("router_limits.changed", { limits: { code: 40, generate: null } }, { targetType: "router_limits", targetId: "all" }))).toMatchObject({ says: "Carlos Benitez changed the classroom router's limits", details: ["Limits: code 40, generate back to the default"] });
    const voices = { voices: [{ name: "calm", id: "x" }], default: "calm", own: true, added: ["calm", "not a name <b>"], removed: ["bright", "deep"] };
    expect(read(row("router_voices.changed", voices, { targetType: "router_voices", targetId: "all" }))).toMatchObject({ says: "Carlos Benitez changed the voices of apps", details: ["Added: calm", "Removed: bright, deep", "Default: calm", "List: The router's own"] });
  });
});

describe("an action without words", () => {
  it("shows which fields it has and none of their values", () => {
    const { says: sentence, details } = read(row("agent.run_stopped", { prompt: "private words", agentId: "x1", "sk-secret value": 1 }));
    expect(sentence).toBe("Carlos Benitez did something this page has no words for yet: agent run stopped, for Ana Lima");
    expect(details).toEqual(["The record also has: prompt, agent id"]);
    expect(read(row("agent.stop_asked")).outcome).toBe("unknown");
    expect(says(row("Not an action!", null, { actorId: null, targetType: "agent_run", targetId: "secret" }))).toBe("The platform or someone whose account is gone did something this page has no words for yet: something without a name, for an agent run");
  });
});

describe("every action", () => {
  // Whatever is in a record by mistake, none of it is a field anyone chose to show.
  const extra = { note: "SECRET", reason: "SECRET", answer: "SECRET", key: "SECRET", token: "SECRET" };

  it.each([...AUDIT_ACTIONS, "new.thing"])("%s reads well with no fields, wrong ones and extra ones", (action) => {
    for (const metadata of [null, [], "text", extra, { from: 1, to: {}, limits: [], weeks: "x", role: "toString", kind: "constructor", expiresAt: "x", lastDay: "x", routerId: "sk-SECRET", name: "sk-SECRET", ...extra }])
      for (const targetType of ["user", "invitation", "github_login", "homework_item", "section", "router_key", "router_limits", "router_voices", "router_backend", "router_backends", "new_thing"]) {
        const text = JSON.stringify(read(row(action, metadata, { actorId: null, targetType, targetId: "sk-nothing" })));
        expect(text).not.toMatch(/SECRET|undefined|null,|NaN|Invalid|\[object|function/);
      }
  });

  it("that the code writes has words and a kind", () => {
    const files = ["lib", "app"].flatMap((folder) => readdirSync(folder, { recursive: true, encoding: "utf8" }).map((file) => `${folder}/${file}`)).filter((file) => /\.tsx?$/.test(file) && !file.includes(".test.") && !file.includes("audit-words"));
    const written = new Set(files.flatMap((file) => {
      const code = readFileSync(file, "utf8");
      if (!/auditLog\.create|makeChange/.test(code)) return [];
      return [...code.matchAll(/"((?:user|invitation|badge|homework|excuse|share_flag|section|router_key|router_limits|router_voices|router_backend)\.[a-z_]+)"/g)].map(([, action]) => action!);
    }));
    // The search still finds them.
    expect(written.size).toBeGreaterThan(20);
    expect([...written].filter((action) => !AUDIT_ACTIONS.includes(action))).toEqual([]);
    const starts = Object.values(AUDIT_KINDS).flatMap((kind) => kind.starts as readonly string[]);
    expect(AUDIT_ACTIONS.filter((action) => !starts.some((start) => action.startsWith(start)))).toEqual([]);
  });
});

it("gives the time in New York, in winter and in summer", () => {
  expect([auditTime(new Date("2026-12-26T04:30:00Z")), auditTime(new Date("2027-07-01T04:30:00Z"))]).toEqual(["Dec 25, 2026, 11:30 PM", "Jul 1, 2027, 12:30 AM"]);
});
