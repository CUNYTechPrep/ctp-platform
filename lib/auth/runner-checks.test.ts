import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import type { RuntimeEnv } from "../env";
import { runnerChecksOn } from "./runner-checks";

const CHECKS: RuntimeEnv = { RUNNER_CHECKS: "1", BETTER_AUTH_URL: "http://localhost:8790" };

it("is on for the browser checks", () => {
  expect(runnerChecksOn(CHECKS)).toBe(true);
});

it.each<[string, RuntimeEnv]>([
  ["nothing turns it on", { ...CHECKS, RUNNER_CHECKS: undefined }],
  ["it's turned on in some other way", { ...CHECKS, RUNNER_CHECKS: "true" }],
  ["a deployed Worker has it by mistake", { ...CHECKS, BETTER_AUTH_URL: "https://ctp.example.org" }],
  ["the address only looks like this computer", { ...CHECKS, BETTER_AUTH_URL: "https://localhost.example.org" }],
  ["there's no address", { ...CHECKS, BETTER_AUTH_URL: undefined }],
  ["it has what only staging and production have", { ...CHECKS, AI: {} }],
  ["it can send real email", { ...CHECKS, RESEND_API_KEY: "made-up" }],
])("is off when %s", (_why, env) => {
  expect(runnerChecksOn(env)).toBe(false);
});

it("isn't in any file that a deploy or a copied example reads", () => {
  for (const file of ["wrangler.jsonc", ".env.example", ".dev.vars.example", ".github/workflows/ci.yml"]) expect(readFileSync(file, "utf8")).not.toContain("RUNNER_CHECKS");
});
