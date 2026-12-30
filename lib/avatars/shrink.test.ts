import { describe, expect, it } from "vitest";

import { fitted } from "./shrink";

describe("fitted", () => {
  it("keeps the shape of a large picture", () => {
    expect(fitted(4032, 3024)).toEqual({ width: 1024, height: 768 });
    expect(fitted(3024, 4032)).toEqual({ width: 768, height: 1024 });
    expect(fitted(20_000, 3)).toEqual({ width: 1024, height: 1 });
  });
  it("never makes one larger", () => expect(fitted(300, 200)).toEqual({ width: 300, height: 200 }));
});
