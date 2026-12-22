import { describe, expect, it } from "vitest";

import { createOutput } from "./output";
import type { RunEvent } from "./protocol";

function collect(limits?: Parameters<typeof createOutput>[1]) {
  const events: RunEvent[] = [];
  return { events, output: createOutput((event) => events.push(event), limits) };
}
const text = (events: RunEvent[]) => events.map((event) => (event.type === "output" ? event.text : "")).join("");
const cuts = (events: RunEvent[]) => events.filter(({ type }) => type === "output-limit").length;

describe("createOutput", () => {
  it("sends each write as it happens", () => {
    const { events, output } = collect();
    output.write("out", "a");
    output.write("err", "b\n");
    expect(events).toEqual([
      { type: "output", stream: "out", text: "a" },
      { type: "output", stream: "err", text: "b\n" },
    ]);
  });

  it("stops at the line limit, says so once and sends nothing after it", () => {
    const { events, output } = collect();
    for (let i = 0; i < 5_000; i += 1) output.write("out", `line ${i}\n`);
    expect(text(events).split("\n")).toHaveLength(1_001);
    expect(text(events).endsWith("line 999\n")).toBe(true);
    expect(cuts(events)).toBe(1);
    expect(events).toHaveLength(1_001);
  });

  it("cuts one big write at the line limit", () => {
    const { events, output } = collect({ lines: 2, chars: 100, writes: 100 });
    output.write("out", "a\nb\nc\nd\n");
    expect(text(events)).toBe("a\nb\n");
    expect(cuts(events)).toBe(1);
  });

  it("stops at the character limit and at the write limit", () => {
    const long = collect({ lines: 10, chars: 5, writes: 100 });
    long.output.write("out", "abcdefgh");
    expect(text(long.events)).toBe("abcde");
    expect(cuts(long.events)).toBe(1);

    const many = collect({ lines: 10, chars: 1_000, writes: 3 });
    for (let i = 0; i < 10; i += 1) many.output.write("out", "x");
    expect(text(many.events)).toBe("xxx");
    expect(cuts(many.events)).toBe(1);
  });
});
