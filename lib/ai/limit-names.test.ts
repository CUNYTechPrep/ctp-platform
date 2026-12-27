import { describe, expect, it } from "vitest";

import { ownLimits, type KeyPart, type RouterLimit } from "./limit-names";

const part = (name: KeyPart["name"], limit: number | null, more: Partial<KeyPart> = {}): KeyPart => ({ name, used: 0, limit, unit: "usd", period: "month", ...more });
const every = (name: KeyPart["name"], value: number | null): RouterLimit => ({ name, value, standard: value, set: false, max: 90, unit: "usd", period: "month" });

describe("ownLimits", () => {
  it("has only the ones that aren't like every key's", () => {
    const parts = [part("code", 25, { own: true }), part("image", 1.5), part("speak", 10, { own: true }), part("vision", 0, { own: true }), part("generate", null, { own: true })];
    expect(ownLimits({ parts, prompt: { limit: 90_000, own: 90_000 } }, [every("code", 10), every("speak", 10), every("vision", 1), every("generate", 2)])).toEqual(["Claude Code $25.00 a month", "Looking at images turned off", "Text without a limit", "prompts up to 90,000 tokens"]);
  });

  it("goes by the key alone when the limits for every key aren't known", () => {
    expect(ownLimits({ parts: [part("speak", 10, { own: true })] }, null)).toEqual(["Speech $10.00 a month"]);
  });

  it("is empty for a key without any", () => {
    expect(ownLimits({}, null)).toEqual([]);
    expect(ownLimits({ parts: [part("code", 10)], prompt: { limit: 60_000, own: null } }, [every("code", 10)])).toEqual([]);
  });
});
