import { describe, expect, it } from "vitest";

import { isSameOrigin } from "./respond";

describe("isSameOrigin", () => {
  it("accepts the same origin, whatever the path", () => {
    expect(isSameOrigin("https://ctp.example.org/api/me/profile", "https://ctp.example.org")).toBe(true);
    expect(isSameOrigin("http://localhost:8787/api/admin/invitations", "http://localhost:8787")).toBe(true);
  });

  it("refuses another origin, another port or another scheme", () => {
    expect(isSameOrigin("https://ctp.example.org/api/x", "https://evil.example")).toBe(false);
    expect(isSameOrigin("http://localhost:8787/api/x", "http://localhost:3000")).toBe(false);
    expect(isSameOrigin("https://ctp.example.org/api/x", "http://ctp.example.org")).toBe(false);
  });

  it("refuses a missing or malformed Origin", () => {
    expect(isSameOrigin("https://ctp.example.org/api/x", null)).toBe(false);
    expect(isSameOrigin("https://ctp.example.org/api/x", "null")).toBe(false);
  });
});
