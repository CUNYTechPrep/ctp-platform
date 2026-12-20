import { describe, expect, it } from "vitest";

import { invitationStatus, statusWhere, type InvitationStatus } from "./status";

const now = new Date("2027-02-01T12:00:00Z");
const future = new Date("2027-03-01T00:00:00Z");
const past = new Date("2027-01-01T00:00:00Z");

describe("invitationStatus", () => {
  it.each<[string, Parameters<typeof invitationStatus>[0], InvitationStatus]>([
    ["open and in time", { expiresAt: future, acceptedAt: null, revokedAt: null }, "pending"],
    ["past its expiry", { expiresAt: past, acceptedAt: null, revokedAt: null }, "expired"],
    ["revoked", { expiresAt: future, acceptedAt: null, revokedAt: past }, "revoked"],
    ["accepted", { expiresAt: future, acceptedAt: past, revokedAt: null }, "accepted"],
    ["accepted then expired", { expiresAt: past, acceptedAt: past, revokedAt: null }, "accepted"],
    ["revoked and expired", { expiresAt: past, acceptedAt: null, revokedAt: past }, "revoked"],
    ["expires exactly now", { expiresAt: now, acceptedAt: null, revokedAt: null }, "expired"],
  ])("%s", (_name, invitation, expected) => {
    expect(invitationStatus(invitation, now)).toBe(expected);
  });

  it("statusWhere mirrors invitationStatus for every status", () => {
    const rows = [
      { expiresAt: future, acceptedAt: null, revokedAt: null },
      { expiresAt: past, acceptedAt: null, revokedAt: null },
      { expiresAt: future, acceptedAt: null, revokedAt: past },
      { expiresAt: future, acceptedAt: past, revokedAt: null },
      { expiresAt: past, acceptedAt: past, revokedAt: past },
    ];
    for (const status of ["pending", "accepted", "revoked", "expired"] as const) {
      const where = statusWhere(status, now);
      // Each where clause is a conjunction of null, not-null and comparison tests. Check it row by row.
      const nullTest = (filter: unknown, value: unknown) => {
        if (filter === undefined) return true;
        if (filter === null) return value === null;
        const f = filter as { not?: unknown };
        return f.not === null ? value !== null : true;
      };
      const ok = (row: (typeof rows)[number]) => {
        const w = where as { acceptedAt?: unknown; revokedAt?: unknown; expiresAt?: { gt?: Date; lte?: Date } };
        const exp = w.expiresAt === undefined ? true : w.expiresAt.gt ? row.expiresAt > now : row.expiresAt <= now;
        return nullTest(w.acceptedAt, row.acceptedAt) && nullTest(w.revokedAt, row.revokedAt) && exp;
      };
      const matching = rows.filter(ok).map((row) => invitationStatus(row, now));
      expect(matching.every((s) => s === status), status).toBe(true);
    }
  });
});
