// The check behind a passed test: every test has exactly one right answer, so
// this is a plain comparison of the returned value with the JSON in the test.

import type { JsonValue } from "./protocol";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}

export function matchesExpected(got: unknown, expected: JsonValue): boolean {
  if (expected === null || typeof expected !== "object") return got === expected;
  if (Array.isArray(expected)) {
    return Array.isArray(got) && got.length === expected.length && expected.every((item, i) => matchesExpected(got[i], item));
  }
  if (!isPlainObject(got)) return false;
  const keys = Object.keys(expected);
  return (
    Object.keys(got).length === keys.length && keys.every((key) => Object.hasOwn(got, key) && matchesExpected(got[key], expected[key]!))
  );
}
