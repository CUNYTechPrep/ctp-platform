import { describe, expect, it } from "vitest";

import type { Permission, StaffRole } from "../permissions";
import { keysInWords, keysSeenBy } from "./keys-seen";

const called = (staffRoles: StaffRole[], extraPermissions: Permission[] = []) => keysSeenBy({ roles: ["STAFF"], staffRoles, extraPermissions }, []).called;

describe("what the pages call the keys someone sees", () => {
  it("names the track only for someone whose keys are all of it", () => {
    expect(called(["WEB_DEV"])).toBe("your track's keys");
    expect(called(["WEB_DEV", "DATA_SCIENCE"])).toBe("your tracks' keys");
    expect(called(["ADMIN"])).toBe("every key");
  });

  it("stays true for someone with a single permission", () => {
    expect(called([], ["tokens.view"])).toBe("the keys you manage");
    expect(called(["WEB_DEV"], ["keys.staff"])).toBe("the keys you manage");
  });

  it("says it at the top of the Keys page", () => {
    expect(keysInWords({ all: false, called: called(["WEB_DEV"]) })).toBe("Your track's keys, and what each used this month.");
    expect(keysInWords({ all: false, called: called([], ["tokens.view"]) })).toBe("The keys you manage, and what each used this month.");
    expect(keysInWords({ all: true, called: called(["ADMIN"]) })).toBe("Who has which key, and what it used this month.");
  });
});
