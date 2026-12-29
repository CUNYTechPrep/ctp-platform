// The address that the button on /sign-in/confirm sends its form to: what it
// reads from the form, and what it passes on to Better Auth.

import { describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/sign-in-link/route";
import { codeHref } from "@/lib/auth/redirect";

vi.mock("@/lib/auth/runtime", () => ({
  withAuth: (use: (auth: { handler: (request: Request) => Response }) => Response) => use({ handler: (request) => new Response(request.url) }),
}));

const ORIGIN = "https://platform.example";
const press = (fields: Record<string, string>) => POST(new Request(`${ORIGIN}/api/sign-in-link`, { method: "POST", body: new URLSearchParams(fields), headers: { origin: ORIGIN } }));

describe("POST /api/sign-in-link", () => {
  it("asks Better Auth to check the form's token, with the longest paths that fit", async () => {
    for (const callbackURL of [`/directory?q=${encodeURIComponent("é &#".repeat(100))}`.padEnd(2_048, "?"), "/directory?q=".padEnd(2_048, "界")]) {
      const asked = new URL(await (await press({ token: "abcDEF", callbackURL, errorCallbackURL: callbackURL })).text());
      expect(asked.pathname).toBe("/api/auth/magic-link/verify");
      expect(Object.fromEntries(asked.searchParams)).toEqual({ token: "abcDEF", callbackURL: codeHref(callbackURL), errorCallbackURL: callbackURL });
    }
  });

  it("sends a form without a token, or one that's far too big, back to sign in", async () => {
    for (const fields of [{ callbackURL: "/" }, { token: "abcDEF", callbackURL: "x".repeat(40_000) }]) {
      const response = await press(fields as Record<string, string>);
      expect([response.status, response.headers.get("location")]).toEqual([303, "/sign-in?error=INVALID_TOKEN"]);
    }
  });
});
