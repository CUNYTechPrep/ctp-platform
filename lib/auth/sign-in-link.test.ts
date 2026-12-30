import { describe, expect, it } from "vitest";

import { AFTER_SIGN_IN } from "./redirect";
import { readSignInLink, signInLinkUrl, verifyRequest } from "./sign-in-link";

const VERIFY = "http://localhost:8787/api/auth/magic-link/verify?token=abcDEF&callbackURL=%2Fdirectory&errorCallbackURL=%2Fsign-in%3Fnext%3D%252Fdirectory";
const read = (url: string) => readSignInLink((name) => new URL(url).searchParams.get(name));

describe("the link in a sign-in email", () => {
  it("opens our page, and the button asks Better Auth for the same thing, by way of the code", () => {
    const link = signInLinkUrl(VERIFY);
    expect(new URL(link).pathname).toBe("/sign-in/confirm");
    const pressed = new Request("http://localhost:8787/api/sign-in-link", { method: "POST", body: new URLSearchParams({ a: "b" }), headers: { cookie: "x=1", "user-agent": "Test" } });
    const request = verifyRequest(pressed, read(link)!);
    expect([request.method, request.url]).toEqual(["GET", VERIFY.replace("callbackURL=%2Fdirectory", "callbackURL=%2Fsign-in%2Fcode%3Fnext%3D%252Fdirectory")]);
    expect(Object.fromEntries(request.headers)).toEqual({ cookie: "x=1", "user-agent": "Test" });
  });

  it("only goes to our own pages afterwards", () => {
    expect(read("http://localhost/?token=abc&callbackURL=https%3A%2F%2Fevil.example&errorCallbackURL=%2F%2Fevil.example")).toEqual({ token: "abc", callbackURL: AFTER_SIGN_IN, errorCallbackURL: "/sign-in" });
  });

  it("is nothing without a token", () => {
    for (const query of ["", "?token=", "?token=a%20b", `?token=${"a".repeat(201)}`]) expect(read(`http://localhost/${query}`)).toBeNull();
  });
});
