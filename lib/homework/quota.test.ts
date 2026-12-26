import { describe, expect, it } from "vitest";

import { quotaOf } from "./quota";

const at = (hour: number, minute = 0) => new Date(Date.UTC(2027, 1, 1, hour, minute));
const day = { start: at(0), end: at(24) };

describe("quotaOf", () => {
  it("carries the pace on to the end", () => {
    const quota = quotaOf({ ...day, limit: 60, used: 10, since: at(10), now: at(12) });
    expect(quota).toMatchObject({ projected: 70, warning: null });
    expect(quota.runsOut).toEqual(at(22));
  });

  it("says nothing yet about a few in the first minutes", () => {
    expect(quotaOf({ ...day, limit: 12, used: 3, since: at(10), now: at(10, 5) }).warning).toBeNull();
  });

  it("warns from half on when the pace is too fast, and from 80% on in any case", () => {
    expect(quotaOf({ ...day, limit: 60, used: 30, since: at(9), now: at(12) }).warning).toBe("on-pace");
    expect(quotaOf({ ...day, limit: 60, used: 30, since: at(1), now: at(23) }).warning).toBeNull();
    expect(quotaOf({ ...day, limit: 60, used: 48, since: at(1), now: at(23, 50) }).warning).toBe("close");
  });

  it("says when nothing is left, also past the limit", () => {
    for (const used of [12, 14]) expect(quotaOf({ ...day, limit: 12, used, since: at(9), now: at(12) })).toMatchObject({ warning: "out", runsOut: null });
  });

  it("has no pace when nothing was used, or when the time is up", () => {
    expect(quotaOf({ ...day, limit: 12, used: 0, now: at(12) })).toMatchObject({ projected: 0, runsOut: null, warning: null });
    expect(quotaOf({ ...day, limit: 12, used: 5, now: at(25) }).projected).toBe(5);
  });
});
