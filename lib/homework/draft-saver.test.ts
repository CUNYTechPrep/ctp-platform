import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDraftSaver, RETRY_AFTER_MS, SAVE_AFTER_MS, type SaveAnswer, type SaveState, type Send } from "./draft-saver";
import type { Unsaved } from "./kept-work";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup(answers: SaveAnswer[]) {
  const states: SaveState[] = [];
  const send = vi.fn<Send>(async () => (answers.length > 0 ? answers.shift()! : { updatedAt: "end" }));
  let count = 0;
  return { states, send, saver: createDraftSaver({ updatedAt: null, send, onState: (state) => states.push(state), newId: () => `save-${++count}` }) };
}

describe("createDraftSaver", () => {
  it("names its saves where the browser has no crypto.randomUUID, as on plain http", async () => {
    vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
    try {
      const names = new Set<string>();
      for (let i = 0; i < 2; i++) {
        const send = vi.fn<Send>(async () => ({ updatedAt: "1" }));
        createDraftSaver({ updatedAt: null, send, onState: () => {} }).change({ body: "a" });
        await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
        names.add(send.mock.calls[0]![0].saveId);
      }
      expect(names.size).toBe(2);
      for (const name of names) expect(name).toMatch(/^[0-9a-f]{32}\.1$/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("waits for a pause, then sends everything typed so far", async () => {
    const { saver, send, states } = setup([{ updatedAt: "1" }]);
    saver.change({ code: { typescript: "a" } });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS - 1);
    saver.change({ code: { python: "b" }, language: "python" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS - 1);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledExactlyOnceWith({ code: { typescript: "a", python: "b" }, language: "python", expectedUpdatedAt: null, saveId: "save-1.1" });
    expect(states).toEqual(["saving", "saved"]);
    // Typing again takes "Saved" back until the next save.
    saver.change({ code: { typescript: "ab" } });
    expect(states.at(-1)).toBe("idle");
  });

  it("sends one at a time, each built on the one before", async () => {
    let finish: (answer: SaveAnswer) => void = () => {};
    const send = vi.fn<Send>().mockImplementationOnce(() => new Promise((resolve) => (finish = resolve))).mockResolvedValue({ updatedAt: "2" });
    const saver = createDraftSaver({ updatedAt: "0", send, onState: () => {}, newId: () => "save" });
    saver.change({ body: "one" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
    saver.change({ body: "two" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS * 3);
    expect(send).toHaveBeenCalledTimes(1);
    finish({ updatedAt: "1" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
    expect(send.mock.calls.map(([body]) => body)).toEqual([{ body: "one", expectedUpdatedAt: "0", saveId: "save.1" }, { body: "two", expectedUpdatedAt: "1", saveId: "save.1" }]);
  });

  it("tries again when the server can't be reached, with what was typed since", async () => {
    const { saver, send, states } = setup([null, { status: 503 }, { updatedAt: "1" }]);
    saver.change({ code: { typescript: "a", python: "p" } });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
    saver.change({ code: { typescript: "b" } });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS + RETRY_AFTER_MS);
    expect(send).toHaveBeenLastCalledWith({ code: { typescript: "b", python: "p" }, expectedUpdatedAt: null, saveId: "save-1.3" });
    expect(states.at(-1)).toBe("saved");
    expect(saver.unsaved).toBe(false);
    // Once one gets through, the count starts over under a new name.
    saver.change({ body: "c" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
    expect(send).toHaveBeenLastCalledWith({ body: "c", expectedUpdatedAt: "1", saveId: "save-2.1" });
  });

  it.each([[409, "stale"], [401, "signed-out"], [403, "closed"], [404, "gone"]] as const)("stops for good after a %s", async (status, state) => {
    const { saver, send, states } = setup([{ status }]);
    saver.change({ body: "a" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
    saver.change({ body: "ab" });
    await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS * 2);
    expect(send).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toBe(state);
    expect(saver.unsaved).toBe(true);
    expect(await saver.flush()).toBe(false);
  });

  it("tries again after the next change when something was too long", async () => {
    const { saver, send, states } = setup([{ status: 422, message: "Too long." }, { updatedAt: "1" }]);
    saver.change({ body: "long" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS + RETRY_AFTER_MS);
    expect([send.mock.calls.length, states.at(-1)]).toEqual([1, "refused"]);
    expect(saver.why).toBe("Too long.");
    saver.change({ body: "short" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
    expect([states.at(-1), saver.why]).toEqual(["saved", undefined]);
  });

  it("saves right away when asked, and says whether it all got through", async () => {
    const { saver, send } = setup([{ updatedAt: "1" }]);
    saver.change({ body: "a" });
    expect(await saver.flush()).toBe(true);
    expect(saver.updatedAt).toBe("1");
    expect(await saver.flush()).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("lets something else change the row in between, and saves after it", async () => {
    const { saver, send } = setup([{ updatedAt: "3" }]);
    let finish: (at: string | null) => void = () => {};
    const other = vi.fn(() => new Promise<string | null>((resolve) => (finish = resolve)));
    const turned = saver.inTurn(other, (at) => at ?? undefined);
    saver.change({ body: "typed meanwhile" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS * 3);
    expect(send).not.toHaveBeenCalled();
    finish("2");
    expect(await turned).toBe("2");
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
    expect(send).toHaveBeenCalledExactlyOnceWith({ body: "typed meanwhile", expectedUpdatedAt: "2", saveId: "save-2.1" });

    // Its answer got lost, so the next save says that it's the same page's.
    void saver.inTurn(other, (at) => at ?? undefined);
    finish(null);
    saver.change({ body: "more" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
    expect(other).toHaveBeenLastCalledWith({ expectedUpdatedAt: "3", saveId: "save-3.1" });
    expect(send).toHaveBeenLastCalledWith({ body: "more", expectedUpdatedAt: "3", saveId: "save-3.2" });
  });

  it("gives what is waiting its last try when the page goes away, and stops there", async () => {
    const { saver, send } = setup([null, null, null]);
    saver.change({ body: "a" });
    const last = saver.flush();
    saver.dispose();
    expect(await last).toBe(false);
    const tries = send.mock.calls.length;
    await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS * 5);
    expect(send).toHaveBeenCalledTimes(tries);
  });
});

describe("stuck", () => {
  it.each([
    ["can't be reached", null],
    ["refuses it", { status: 409 }],
    ["finds it too long", { status: 422 }],
  ])("is stuck while the server %s, and not while it's only waiting", async (_, answer) => {
    const { saver } = setup([answer]);
    expect(saver.stuck).toBe(false);
    saver.change({ body: "a" });
    expect(saver.stuck).toBe(false);
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
    expect(saver.stuck).toBe(true);
    saver.dispose();
  });

  it("isn't stuck anymore once it's saved", async () => {
    const { saver } = setup([null, { updatedAt: "1" }]);
    saver.change({ body: "a" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS + RETRY_AFTER_MS);
    expect(saver.stuck).toBe(false);
  });

  it("stays stuck during a next try that takes long", async () => {
    let finish: (answer: SaveAnswer) => void = () => {};
    const send = vi.fn<Send>().mockResolvedValueOnce(null).mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const saver = createDraftSaver({ updatedAt: null, send, onState: () => {}, newId: () => "save" });
    saver.change({ body: "a" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS + RETRY_AFTER_MS);
    expect(send).toHaveBeenCalledTimes(2);
    expect(saver.stuck).toBe(true);
    finish({ updatedAt: "1" });
    await vi.advanceTimersByTimeAsync(0);
    expect(saver.stuck).toBe(false);
  });

  it("keeps what isn't saved until it is, and what was typed during a save too", async () => {
    const keep = vi.fn((work: Unsaved | null) => work !== null);
    let finish: (answer: SaveAnswer) => void = () => {};
    const send = vi.fn<Send>().mockImplementationOnce(() => new Promise((resolve) => (finish = resolve))).mockResolvedValueOnce(null).mockResolvedValue({ updatedAt: "2" });
    const saver = createDraftSaver({ updatedAt: "0", send, onState: () => {}, newId: () => "save", keep });
    saver.change({ code: { python: "a" } });
    expect(keep).toHaveBeenLastCalledWith({ patch: { code: { python: "a" } }, expectedUpdatedAt: "0", name: "save", tries: 0, sent: false });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
    expect(keep).toHaveBeenLastCalledWith({ patch: { code: { python: "a" } }, expectedUpdatedAt: "0", name: "save", tries: 1, sent: true });
    saver.change({ code: { typescript: "b" } });
    expect(keep).toHaveBeenLastCalledWith({ patch: { code: { python: "a", typescript: "b" } }, expectedUpdatedAt: "0", name: "save", tries: 1, sent: false });
    finish({ updatedAt: "1" });
    await vi.advanceTimersByTimeAsync(0);
    expect(keep).toHaveBeenLastCalledWith({ patch: { code: { typescript: "b" } }, expectedUpdatedAt: "1", name: "save", tries: 0, sent: false });
    // This try gets no answer, so it stays.
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
    expect(saver.kept).toBe(true);
    await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS);
    expect(keep).toHaveBeenLastCalledWith(null);
    expect(saver.kept).toBe(false);
  });

  it("keeps what is typed after saving can't work anymore", async () => {
    const keep = vi.fn((work: Unsaved | null) => work !== null);
    const saver = createDraftSaver({ updatedAt: "0", send: async () => ({ status: 401 }), onState: () => {}, keep });
    saver.change({ body: "a" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
    saver.change({ body: "ab" });
    expect(keep).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { body: "ab" } }));
  });

  it("goes on from what an earlier page couldn't save, as its next try", async () => {
    const send = vi.fn<Send>(async () => ({ updatedAt: "3" }));
    const saver = createDraftSaver({ updatedAt: "2", send, onState: () => {}, restored: { patch: { body: "a" }, expectedUpdatedAt: "1", name: "before", tries: 4, sent: true } });
    expect(await saver.flush()).toBe(true);
    expect(send).toHaveBeenCalledExactlyOnceWith({ body: "a", expectedUpdatedAt: "1", saveId: "before.5" });
  });

  it("says that it's not kept anymore once the browser's copy is gone", () => {
    let there = true;
    const saver = createDraftSaver({ updatedAt: null, send: vi.fn<Send>(async () => null), onState: () => {}, keep: (work) => work !== null, has: () => there });
    saver.change({ body: "a" });
    expect(saver.kept).toBe(true);
    there = false;
    expect(saver.kept).toBe(false);
  });
});
