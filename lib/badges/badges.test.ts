import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { BadgeKind } from "../../generated/prisma-node/enums";
import { badgeChangeSchema, badgeInWords, badgesForStaff, badgesFrom, badgesOnProfile, LEVELS, ROLE_BADGES } from "./badges";

describe("badges", () => {
  it("has the same kinds as the database", () => {
    expect(Object.values(BadgeKind)).toEqual(["LEVEL", ...ROLE_BADGES]);
  });

  it("starts everyone at FE1, which only staff see", () => {
    expect(badgesFrom([])).toEqual({ level: 1, roles: [] });
    expect(badgesOnProfile([], true)).toEqual([]);
    expect(badgesForStaff(badgesFrom([])).map(({ label }) => label)).toEqual(["FE1"]);
  });

  it("gives others only the badges the owner shows, the level first", () => {
    const rows = [
      { kind: "PLATFORM" as const, level: null, shown: true },
      { kind: "TPM" as const, level: null, shown: false },
      { kind: "LEVEL" as const, level: 3, shown: true },
    ];
    expect(badgesOnProfile(rows, false).map(({ label }) => label)).toEqual(["FE3", "Platform"]);
    expect(badgesOnProfile(rows, true).map(({ label, shown }) => [label, shown])).toEqual([["FE3", true], ["TPM", false], ["Platform", true]]);
    expect(badgesOnProfile([{ kind: "LEVEL", level: 2, shown: false }], false)).toEqual([]);
  });

  it("says what each badge is", () => {
    expect(badgeInWords({ kind: "LEVEL", label: "FE1" })).toEqual({ alt: "Fellow Engineer 1 badge", about: "Level 1 of 4 on the Fellow Engineer ladder. Every fellow starts here." });
    expect(badgeInWords({ kind: "LEVEL", label: "FE3" })).toEqual({ alt: "Fellow Engineer 3 badge", about: "Level 3 of 4 on the Fellow Engineer ladder. CTP staff give it." });
    expect(badgeInWords({ kind: "DEVOPS", label: "DevOps" })).toEqual({ alt: "DevOps badge", about: "For the DevOps role on a team. CTP staff give it." });
  });

  it("has a picture for every badge", () => {
    for (const level of LEVELS) for (const { picture } of badgesForStaff({ level, roles: [...ROLE_BADGES] })) expect(existsSync(new URL(`../../public${picture}`, import.meta.url)), picture).toBe(true);
  });

  it.each([
    { kind: "LEVEL", from: 1, to: 5 },
    { kind: "LEVEL", from: 2, to: 2 },
    { kind: "LEVEL", to: 2 },
    { kind: "TPM" },
    { kind: "FE2", give: true },
  ])("refuses $kind $from $to", (change) => {
    expect(badgeChangeSchema.safeParse({ userId: "u1", change }).success).toBe(false);
  });
});
