import { describe, expect, it, vi } from "vitest";
import { looksPersonal } from "../analytics/personal-fields";
import { EVENT_CATALOG } from "./catalog";
import { isValidEventName } from "./names";
import { EventError, buildEventRow, recordEvent, recordEventSafely, type EventWriter } from "./record";

function fakeWriter() {
  const rows: unknown[] = [];
  const writer: EventWriter = {
    event: {
      create: async (args) => {
        rows.push(args.data);
        return args.data;
      },
    },
  };
  return { writer, rows };
}

describe("the event catalog", () => {
  it("only holds names that follow the convention", () => {
    for (const name of Object.keys(EVENT_CATALOG)) expect(isValidEventName(name), name).toBe(true);
  });

  it("has no property that looks personal", () => {
    for (const [name, entry] of Object.entries(EVENT_CATALOG)) {
      const keys = Object.keys(entry.properties.shape);
      expect(keys.filter(looksPersonal), name).toEqual([]);
    }
  });
});

describe("buildEventRow", () => {
  it("fills module and subject type from the name and catalog", () => {
    const row = buildEventRow("core.profile.viewed", {
      actorId: "u1",
      subjectId: "p1",
      properties: { viewerRole: "FELLOW" },
    });
    expect(row).toEqual({
      name: "core.profile.viewed",
      module: "core",
      actorId: "u1",
      subjectType: "profile",
      subjectId: "p1",
      properties: { viewerRole: "FELLOW" },
    });
  });

  it("allows a logged-out actor", () => {
    const row = buildEventRow("core.profile.viewed", { subjectId: "p1", properties: { viewerRole: null } });
    expect(row.actorId).toBeNull();
  });

  it("refuses a name that is not in the catalog", () => {
    // @ts-expect-error: not a catalogued name
    expect(() => buildEventRow("core.profile.deleted", { properties: {} })).toThrow(EventError);
  });

  it("refuses properties that do not match, naming the field but not the value", () => {
    expect(() =>
      buildEventRow("core.user.signed_in", {
        // @ts-expect-error: wrong method
        properties: { method: "password", role: "FELLOW" },
      }),
    ).toThrow(/method/);
  });

  it("refuses extra properties, so a personal field cannot ride along", () => {
    expect(() =>
      buildEventRow("core.user.signed_in", {
        // @ts-expect-error: extra key
        properties: { method: "github", role: "FELLOW", email: "someone@example.com" },
      }),
    ).toThrow(EventError);
  });
});

describe("recordEvent", () => {
  it("writes one row", async () => {
    const { writer, rows } = fakeWriter();
    await recordEvent(writer, "core.invitation.accepted", { subjectId: "inv1", properties: { role: "MENTOR" } });
    expect(rows).toHaveLength(1);
  });
});

describe("recordEventSafely", () => {
  it("returns false and logs only the name when the write fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const writer: EventWriter = {
      event: {
        create: async () => {
          throw new Error("connection refused at 10.0.0.1 for someone@example.com");
        },
      },
    };
    const ok = await recordEventSafely(writer, "core.profile.viewed", { properties: { viewerRole: null } });
    expect(ok).toBe(false);
    const logged = error.mock.calls.flat().join(" ");
    expect(logged).toContain("core.profile.viewed");
    expect(logged).not.toContain("someone@example.com");
    error.mockRestore();
  });
});

describe("looksPersonal", () => {
  it.each(["email", "userEmail", "githubLogin", "name", "fullName", "bio", "linkedinUrl", "phone", "ipAddress"])(
    "%s looks personal",
    (key) => {
      expect(looksPersonal(key)).toBe(true);
    },
  );
  it.each(["role", "method", "skillCount", "hasBio", "hasLinkedin", "visibility", "variant", "event_name", "email_verified"])(
    "%s does not",
    (key) => {
      expect(looksPersonal(key)).toBe(false);
    },
  );
});
