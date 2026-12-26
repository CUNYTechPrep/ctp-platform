import { describe, expect, it } from "vitest";

import { MAX_LOG_CHARS } from "./ai-log";
import { chatKey } from "./kept-chat";
import { dropOldSessions, keepSession, MAX_SESSIONS, readSession, SESSION_DAYS, sessionKeys, setBeforeSessions } from "./kept-sessions";
import { workKey } from "./kept-work";

/** A browser's storage with room for so many characters. */
function browser(room = Infinity, refuse = "QuotaExceededError") {
  const all = new Map<string, string>();
  return {
    all,
    get length() {
      return all.size;
    },
    key: (index: number) => [...all.keys()][index] ?? null,
    getItem: (key: string) => all.get(key) ?? null,
    removeItem: (key: string) => void all.delete(key),
    setItem(key: string, value: string) {
      const used = [...all].reduce((sum, [name, text]) => sum + (name === key ? 0 : name.length + text.length), 0);
      if (used + key.length + value.length > room) throw new DOMException("No room", refuse);
      all.set(key, value);
    },
  };
}
const at = (day: number, hour = 12) => new Date(Date.UTC(2027, 1, day, hour));
let id = 0;
const newId = () => `n${(id += 1)}`;
const keep = (store: ReturnType<typeof browser>, text: string, now: Date, userId = "me", key?: string) => keepSession(store, userId, text, { key, now, newId });
const texts = (store: ReturnType<typeof browser>, userId = "me") => [...store.all].filter(([key]) => key.startsWith(sessionKeys(userId))).map(([key, value]) => readSession(key, value)!.text);

describe("keeping a session", () => {
  it("hides secrets once more, and never has more than the helper shows", () => {
    const store = browser();
    keep(store, "You: use it\nPASSWORD=made-up-value", at(1));
    keep(store, "a ".repeat(MAX_LOG_CHARS), at(2));
    expect(JSON.stringify([...store.all])).not.toContain("made-up-value");
    expect(texts(store)[1]).toHaveLength(MAX_LOG_CHARS);
  });

  it("writes over the same one after a cut, and doesn't bring back one they deleted", () => {
    const store = browser();
    const key = keep(store, "You: one private thing", at(1))!;
    expect(keep(store, "You: one", at(1, 13), "me", key)).toBe(key);
    expect(texts(store)).toEqual(["You: one"]);
    expect(keep(store, "You: one", at(2))).toBe(key);
    store.removeItem(key);
    expect(keep(store, "You: on", at(2), "me", key)).toBeNull();
    expect(store.length).toBe(0);
  });

  it("deletes it when everything in the box is cut", () => {
    const store = browser();
    const key = keep(store, "You: one", at(1))!;
    expect(keep(store, "  ", at(1), "me", key)).toBeNull();
    expect(store.length).toBe(0);
  });

  it("keeps the newest ones for each account, and leaves another account's alone", () => {
    const store = browser();
    keep(store, "You: theirs", at(1), "someone");
    for (let day = 1; day <= MAX_SESSIONS + 2; day += 1) keep(store, `You: day ${day}`, at(day));
    expect(texts(store)).toHaveLength(MAX_SESSIONS);
    expect(texts(store)).not.toContain("You: day 2");
    expect(texts(store)).toContain("You: day 3");
    expect(texts(store, "someone")).toEqual(["You: theirs"]);
  });

  it("deletes everyone's old ones, and what can't be read", () => {
    const store = browser();
    keep(store, "You: old", at(1), "someone");
    keep(store, "You: newer", at(3));
    store.setItem(`${sessionKeys("me")}bad`, "{oops");
    store.setItem(chatKey("me", "a"), "a chat");
    dropOldSessions(store, new Date(at(2).getTime() + SESSION_DAYS * 24 * 60 * 60 * 1_000));
    expect([texts(store), texts(store, "someone"), store.getItem(chatKey("me", "a"))]).toEqual([["You: newer"], [], "a chat"]);
  });
});

describe("a full browser", () => {
  it("doesn't keep a new session, and leaves everything else", () => {
    const store = browser(300);
    store.setItem(chatKey("me", "a"), "c".repeat(200));
    store.setItem(workKey("me", "b"), "w".repeat(20));
    expect(keep(store, `You: ${"x".repeat(100)}`, at(1))).toBeNull();
    expect([...store.all.keys()]).toEqual([chatKey("me", "a"), workKey("me", "b")]);
  });

  it("gives up the oldest sessions for a chat or unsaved work, and only as many as it takes", () => {
    const store = browser(500);
    store.setItem(chatKey("me", "a"), "c".repeat(100));
    keep(store, `You: old ${"x ".repeat(30)}`, at(1), "someone");
    keep(store, `You: new ${"x ".repeat(30)}`, at(2));
    setBeforeSessions(store, workKey("me", "b"), "w".repeat(150));
    expect([texts(store, "someone").length, texts(store).length]).toEqual([0, 1]);
    expect(store.getItem(workKey("me", "b"))).toHaveLength(150);
    expect(store.getItem(chatKey("me", "a"))).toHaveLength(100);
    // More than there is room for at all. The chat and the work that were there stay.
    expect(() => setBeforeSessions(store, chatKey("me", "c"), "c".repeat(600))).toThrow("No room");
    expect([...store.all.keys()]).toEqual([chatKey("me", "a"), workKey("me", "b")]);
  });

  it("deletes no session when the browser refuses for another reason", () => {
    const store = browser(200, "SecurityError");
    keep(store, "You: one", at(1));
    expect(() => setBeforeSessions(store, chatKey("me", "a"), "c".repeat(300))).toThrow();
    expect(texts(store)).toEqual(["You: one"]);
  });
});
