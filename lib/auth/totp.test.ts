import { expect, it } from "vitest";

import { base32, codeAt, matchingStep, newSecret, setUpAddress, stepAt } from "./totp";

const SECRET = new TextEncoder().encode("12345678901234567890");
const at = (seconds: number) => new Date(seconds * 1000);

it("makes the codes of the standard (RFC 6238, the last six digits of its SHA-1 examples)", () => {
  for (const [seconds, code] of [[59, "287082"], [1111111109, "081804"], [1111111111, "050471"], [1234567890, "005924"], [2000000000, "279037"], [20000000000, "353130"]] as const) expect(codeAt(SECRET, stepAt(at(seconds)))).toBe(code);
});

it("writes a secret like apps take it (RFC 4648)", () => {
  for (const [text, encoded] of [["", ""], ["f", "MY"], ["fo", "MZXQ"], ["foo", "MZXW6"], ["foob", "MZXW6YQ"], ["fooba", "MZXW6YTB"], ["foobar", "MZXW6YTBOI"]] as const) expect(base32(new TextEncoder().encode(text))).toBe(encoded);
  expect(base32(newSecret())).toMatch(/^[A-Z2-7]{32}$/);
});

it("takes the code of now, just before and just after, and none twice", () => {
  const now = at(1111111111);
  const step = stepAt(now);
  for (const near of [step - 1, step, step + 1]) expect(matchingStep(SECRET, codeAt(SECRET, near), now, 0)).toBe(near);
  for (const far of [step - 2, step + 2]) expect(matchingStep(SECRET, codeAt(SECRET, far), now, 0)).toBeNull();
  expect(matchingStep(SECRET, codeAt(SECRET, step), now, step)).toBeNull();
  expect(matchingStep(SECRET, codeAt(SECRET, step - 1), now, step)).toBeNull();
  expect(matchingStep(SECRET, codeAt(SECRET, step + 1), now, step)).toBe(step + 1);
  for (const wrong of ["", "12345", "1234567", "abcdef", "١٢٣٤٥٦"]) expect(matchingStep(SECRET, wrong, now, 0)).toBeNull();
});

it("makes an address that apps read", () => {
  const url = new URL(setUpAddress(SECRET, "pat+work@example.org", "CUNY Tech Prep"));
  expect(url.protocol + "//" + url.host).toBe("otpauth://totp");
  expect(decodeURIComponent(url.pathname)).toBe("/CUNY Tech Prep:pat+work@example.org");
  expect(Object.fromEntries(url.searchParams)).toEqual({ secret: base32(SECRET), issuer: "CUNY Tech Prep", algorithm: "SHA1", digits: "6", period: "30" });
  expect(url.href).not.toContain("+");
});
