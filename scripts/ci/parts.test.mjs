import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The checks run in parts, side by side. A part with a typing mistake would run
// nothing and still be green, so this keeps the list and the steps together.
const workflow = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
const parts = [...workflow.matchAll(/^ +- \{ run: (\w+), name: "[^"]+"(?:, part: (\d+)\/(\d+))?/gm)].map(([, run, number, of]) => ({ run, number: Number(number ?? 1), of: Number(of ?? 1) }));
const steps = workflow.split(/^ {6}- name: /m).slice(1);
const runsOf = (step) => [...(/^ {8}if: (.*)$/m.exec(step)?.[1] ?? "").matchAll(/matrix\.run == '(\w+)'/g)].map(([, run]) => run);

describe("the parts of the checks", () => {
  it("each have steps, and each step has a part", () => {
    expect(new Set(steps.flatMap(runsOf))).toEqual(new Set(parts.map(({ run }) => run)));
  });

  it("are all there when a check is split", () => {
    for (const run of new Set(parts.map((part) => part.run))) {
      const same = parts.filter((part) => part.run === run);
      expect(same.map(({ number, of }) => `${number}/${of}`), run).toEqual(same.map((_, i) => `${i + 1}/${same.length}`));
    }
  });

  // The production deploy looks for this check by its name.
  it("end in one check that the production deploy waits for", () => {
    const deploy = readFileSync(new URL("../../.github/workflows/deploy-production.yml", import.meta.url), "utf8");
    const name = /\n  check:\n    name: (.+)\n    needs: parts\n    if: always\(\)\n/.exec(workflow)?.[1];
    expect(deploy).toContain(`select(.name == "${name}")`);
  });

  it.each([
    ["code", "pnpm db:check"],
    ["code", "pnpm typecheck"],
    ["code", "pnpm lint"],
    ["code", "pnpm test"],
    ["stories", 'pnpm test:stories --shard "$PART"'],
    ["stories", "pnpm build-storybook"],
    ["smoke", "pnpm build:bundle"],
    ["smoke", "pnpm smoke"],
    ["pages", "pnpm build:bundle"],
    ["pages", 'pnpm verify:pages --part "$PART"'],
    ["selftest", "pnpm verify:pages:selftest"],
  ])("%s runs %s", (run, command) => {
    const step = steps.find((step) => step.includes(`run: ${command}\n`));
    expect(runsOf(step ?? "")).toContain(run);
    // A step for one part of a split check goes by "1/", so it's still there when there are more parts.
    expect(step).not.toMatch(/if: .*matrix\.part ==/);
  });
});
