import { describe, expect, it } from "vitest";

import { looksLike, withoutText } from "./private";

describe("what a text looks like", () => {
  it.each([
    ["No account for ana.ruiz+1@example.com here", "email"],
    ["see https://example.org/x", "link"],
    ["/invite?link=abc", "link"],
    ["postgresql://user:hunter2@localhost/ctp", "link"],
    ["the key sk-abc123def456ghi789jkl", "key"],
    ["one\ntwo", "long text"],
    ["a b ".repeat(40), "long text"],
    ["classroom router: no clear answer about a key's state", null],
    ["GET /homework/week/[week]/[slug]", null],
  ])("%s", (text, kind) => expect(looksLike(text)).toBe(kind));
});

describe("an error without its text", () => {
  it("keeps its kind, its code and where it happened, and nothing else that hangs on it", () => {
    const thrown = Object.assign(new SyntaxError('Unexpected token, "Ana wrote this" is not valid JSON\n    at my heart:1:2', { cause: new Error("Key (email)=(ana@example.com) already exists.") }), { code: "P2002", meta: { target: "ana" } });
    const { error, found } = withoutText(thrown, "saving: ");
    expect(error.name).toBe("SyntaxError");
    expect(error.message).toBe("saving: its text is left out (P2002)");
    expect(error.stack).toMatch(/^SyntaxError: saving: its text is left out \(P2002\)\n\s+at .*private\.test/);
    expect(error).not.toHaveProperty("meta");
    expect(found).toBe("email");
    expect(`${error.stack}${(error.cause as Error).message}${(error.cause as Error).stack}`).not.toMatch(/Ana|ana@|heart/);
  });

  it("says the common mistakes in code, up to the part that could be someone's", () => {
    expect(withoutText(new TypeError("Cannot read properties of undefined (reading 'Ana')"), "").error.message).toBe("Cannot read properties of undefined");
    expect(withoutText(new TypeError("people.map is not a function"), "").error.message).toBe("people.map is not a function");
  });

  it("takes what isn't an error", () => {
    expect(withoutText("ana@example.com", "")).toMatchObject({ found: "email", error: { message: "something that isn't an error was thrown" } });
    expect(withoutText({ email: "ana@example.com" }, "").error.message).toBe("something that isn't an error was thrown");
  });
});
