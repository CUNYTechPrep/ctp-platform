import { describe, expect, it } from "vitest";

import { limitInWords, monthOf } from "./limit-words";
import type { PartnerMonth } from "./partner-account";

const NOW = new Date("2027-02-19T17:00:00Z");
const month = (ownLimit: number | null, ctpLimit: number | null, usd: number | null = 186) => ({
  used: (usd === null ? { state: "unavailable" } : { state: "ok", usd, tokensIn: null, tokensOut: null }) as PartnerMonth["used"],
  ownLimit,
  ctpLimit,
  holds: ownLimit === null ? ctpLimit : ctpLimit === null ? ownLimit : Math.min(ownLimit, ctpLimit),
});

describe("what the dashboard of a partner says first", () => {
  it.each<[string, number | null, number | null, string]>([
    ["their own limit is lower", 300, 400, "$186.00 of your $300.00 limit is used."],
    ["both are the same", 300, 300, "$186.00 of your $300.00 limit is used."],
    ["CTP's is lower", 400, 300, "$186.00 of CTP's $300.00 limit is used."],
    ["only CTP has one", null, 300, "$186.00 of CTP's $300.00 limit is used."],
    ["nobody has one", null, null, "$186.00 is used this month."],
  ])("names the limit that holds when %s", (_, own, ctp, title) => {
    expect(limitInWords(month(own, ctp), NOW)).toMatchObject({ title, next: "The count starts again on March 1.", stopped: false });
  });

  it("doesn't speak of stopping at a limit that isn't there", () => {
    expect(limitInWords(month(null, null), NOW).note).toBe("There's no limit on your account.");
    expect(limitInWords(month(300, null), NOW).note).toBe("At the limit, everything on your account stops until then.");
  });

  it("says that something is in the way once the limit is used up", () => {
    expect(limitInWords(month(186, 400), NOW).stopped).toBe(true);
    expect(limitInWords(month(100, 400), NOW)).toMatchObject({ title: "$186.00 of your $100.00 limit is used.", stopped: true });
    expect(limitInWords(month(186.01, 400), NOW).stopped).toBe(false);
  });

  it("says who can start it again when a limit is 0", () => {
    expect(limitInWords(month(0, 400), NOW)).toMatchObject({ title: "Your limit is $0.00, so everything on your account is stopped.", next: "Change your limit to start it again.", stopped: true });
    // Theirs can be 0 too, but changing it wouldn't start anything.
    for (const own of [400, 0, null]) expect(limitInWords(month(own, 0, null), NOW)).toMatchObject({ title: "CTP's limit is $0.00, so everything on your account is stopped.", next: "Contact CTP to start it again." });
  });

  it("doesn't guess when the numbers aren't there", () => {
    expect(limitInWords(month(300, 400, null), NOW)).toEqual({ title: "How much is used isn't available right now.", next: "Try again in a minute.", note: "The limits still hold.", stopped: false });
  });

  it("goes by the router's months, which start at midnight UTC", () => {
    const late = new Date("2027-12-31T23:59:59Z");
    expect([monthOf(late), limitInWords(month(300, null), late).next]).toEqual(["December", "The count starts again on January 1."]);
    // It's still February in New York.
    expect(monthOf(new Date("2027-03-01T02:00:00Z"))).toBe("March");
  });
});
