import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createRunner } from "./client";

// A page with only what the client uses. The test plays the frame.
type FakeFrame = { got: unknown[]; onPage: boolean; contentWindow: { postMessage: (message: unknown) => void } };
let frames: FakeFrame[] = [];
let hear: (event: { source: unknown; data: unknown }) => void = () => {};
const say = (frame: FakeFrame, data: unknown) => hear({ source: frame.contentWindow, data });
const onPage = () => frames.filter((frame) => frame.onPage);

beforeEach(() => {
  vi.useFakeTimers();
  frames = [];
  vi.stubGlobal("window", { addEventListener: (_type: string, listener: typeof hear) => (hear = listener), removeEventListener: () => {} });
  vi.stubGlobal("document", {
    createElement: () => {
      const frame: FakeFrame = { got: [], onPage: false, contentWindow: { postMessage: (message) => frame.got.push(message) } };
      frames.push(frame);
      return Object.assign(frame, { style: {}, setAttribute: () => {}, remove: () => (frame.onPage = false) });
    },
    body: { appendChild: (frame: FakeFrame) => (frame.onPage = true) },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const hello = { language: "typescript", code: "hello" } as const;

describe("a frame that doesn't open", () => {
  it("is put on the page again, and the run goes to the one that opens", async () => {
    const runner = createRunner();
    const { ended } = runner.run(hello, () => {});
    vi.advanceTimersByTime(10_000);
    vi.advanceTimersByTime(20_000);
    expect([frames.length, onPage().length]).toEqual([3, 1]);
    // One that was taken away has nothing more to say.
    say(frames[0]!, { type: "ready" });
    expect(frames[0]!.got).toEqual([]);
    say(frames[2]!, { type: "ready" });
    expect(frames[2]!.got).toEqual([{ type: "run", request: { id: 1, ...hello } }]);
    say(frames[2]!, { type: "event", id: 1, event: { type: "ended", end: { status: "finished" } } });
    expect(await ended).toEqual({ status: "finished" });
    vi.advanceTimersByTime(200_000);
    expect(frames).toHaveLength(3);
  });

  it("ends the run when none of them opens, and the next run starts over", async () => {
    const runner = createRunner();
    const { ended } = runner.run(hello, () => {});
    vi.advanceTimersByTime(93_000);
    expect(await ended).toMatchObject({ status: "unavailable" });
    expect(onPage()).toEqual([]);
    const before = frames.length;
    runner.run(hello, () => {});
    expect([frames.length, onPage().length]).toEqual([before + 1, 1]);
    runner.dispose();
    vi.advanceTimersByTime(200_000);
    expect([frames.length, onPage().length]).toEqual([before + 1, 0]);
  });
});

it("never starts a run that was stopped before the frame opened", async () => {
  const runner = createRunner();
  const { ended, stop } = runner.run(hello, () => {});
  stop();
  expect(await ended).toEqual({ status: "stopped" });
  say(frames[0]!, { type: "ready" });
  expect(frames[0]!.got).toEqual([]);
  runner.dispose();
});

describe("a frame that stopped answering", () => {
  const run = { type: "run", request: { id: 1, ...hello } };
  const loading = { type: "event", id: 1, event: { type: "loading" } };
  const opened = () => {
    const runner = createRunner();
    runner.warm("typescript");
    say(frames[0]!, { type: "ready" });
    return runner;
  };

  it("is replaced, and the new one gets the same run", () => {
    opened().run(hello, () => {});
    vi.advanceTimersByTime(3_000);
    expect(onPage()).toEqual([frames[1]]);
    say(frames[1]!, { type: "ready" });
    expect(frames[1]!.got).toEqual([run]);
  });

  it("is replaced when it died after it took the run, before the code started", () => {
    opened().run(hello, () => {});
    say(frames[0]!, loading);
    vi.advanceTimersByTime(6_000);
    expect(onPage()).toEqual([frames[1]]);
    say(frames[1]!, { type: "ready" });
    expect(frames[1]!.got).toEqual([run]);
  });

  it("is kept while it answers, however long the loading takes", () => {
    opened().run(hello, () => {});
    say(frames[0]!, loading);
    for (let seconds = 0; seconds < 60; seconds += 3) {
      vi.advanceTimersByTime(3_000);
      expect(frames[0]!.got.at(-1)).toEqual({ type: "ping" });
      say(frames[0]!, { type: "pong" });
    }
    expect(frames).toHaveLength(1);
  });

  it("doesn't bring back a run that was stopped, or one that a newer run took over from", async () => {
    const runner = opened();
    const first = runner.run(hello, () => {});
    say(frames[0]!, loading);
    vi.advanceTimersByTime(1_000);
    const second = runner.run({ ...hello, code: "second" }, () => {});
    vi.advanceTimersByTime(5_000);
    expect(await first.ended).toEqual({ status: "stopped" });
    say(frames[1]!, { type: "ready" });
    expect(frames[1]!.got).toEqual([{ type: "run", request: { id: 2, ...hello, code: "second" } }]);
    say(frames[1]!, { type: "event", id: 2, event: { type: "loading" } });
    second.stop();
    vi.advanceTimersByTime(6_000);
    expect(await second.ended).toEqual({ status: "stopped" });
    expect(onPage()).toEqual([]);
  });
});
