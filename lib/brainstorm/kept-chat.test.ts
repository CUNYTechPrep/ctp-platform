import { describe, expect, it } from "vitest";

import { forgetChats, hasChats, type Store } from "./forget-chats";
import { chatKeeper, chatKey, fitting, NO_CHAT, type Chat } from "./kept-chat";
import { MAX_DRAFTS } from "./shapes";

function memory(): Store & { all: Map<string, string> } {
  const all = new Map<string, string>();
  return { all, getItem: (key) => all.get(key) ?? null, setItem: (key, value) => void all.set(key, value), removeItem: (key) => void all.delete(key), key: (at) => [...all.keys()][at] ?? null, get length() { return all.size; } };
}
const at = (day: number) => () => new Date(Date.UTC(2027, 1, day));
const chat: Chat = {
  ...NO_CHAT,
  messages: [{ fromAi: false, text: "A search" }, { fromAi: true, text: "For whom?" }],
  drafts: [{ id: 1, used: false, title: "Search", done: "It finds a place.", week: 5, labels: ["type: feature"], blockedBy: [{ key: "1#2", number: 2, title: "Places", url: "https://github.com/example/map/issues/2", team: null, open: true }] }],
  text: "Students at",
  form: { id: 1, draft: { title: "Search by", done: "", week: null, labels: [], blockedBy: [] } },
};

describe("a chat in the browser", () => {
  it("comes back to the same account and team, and to nobody else", () => {
    const store = memory();
    chatKeeper(chatKey("maya", "owls"), () => store, at(1)).keep(chat);
    expect(chatKeeper(chatKey("maya", "owls"), () => store, at(2)).read()).toEqual(chat);
    for (const key of [chatKey("ben", "owls"), chatKey("maya", "larks")]) expect(chatKeeper(key, () => store, at(2)).read()).toEqual(NO_CHAT);
  });

  it("is gone after starting over, signing out and 30 days", () => {
    const store = memory();
    const keeper = chatKeeper(chatKey("maya", "owls"), () => store, at(1));
    keeper.keep(chat);
    keeper.keep(NO_CHAT);
    expect(store.all.size).toBe(0);
    store.setItem("ctp-work:maya:1", "homework");
    keeper.keep(chat);
    chatKeeper(chatKey("ben", "owls"), () => store, at(1)).keep(chat);
    expect(hasChats(() => store)).toBe(true);
    forgetChats(() => store);
    expect(hasChats(() => store)).toBe(false);
    expect([...store.all.keys()]).toEqual(["ctp-work:maya:1"]);
    keeper.keep(chat);
    // Opening anyone's chat on this computer does it.
    expect(chatKeeper(chatKey("ben", "owls"), () => store, () => new Date(Date.UTC(2027, 2, 5))).read()).toEqual(NO_CHAT);
    expect([...store.all.keys()]).toEqual(["ctp-work:maya:1"]);
  });

  it("keeps every draft, also with more than the page lets someone add", () => {
    const store = memory();
    const keeper = chatKeeper(chatKey("maya", "owls"), () => store, at(1));
    const many = { ...chat, drafts: Array.from({ length: MAX_DRAFTS + 1 }, (_, one) => ({ ...chat.drafts[0]!, id: one + 1 })) };
    keeper.keep(many);
    expect(keeper.read()).toEqual(many);
  });

  it("drops the oldest messages first when there are too many", () => {
    const messages = ["aaaa", "bbbb", "cccc"].map((text) => ({ fromAi: false, text }));
    expect(fitting(messages, 12)).toEqual(messages);
    expect(fitting(messages, 11).map(({ text }) => text)).toEqual(["bbbb", "cccc"]);
    expect(fitting(messages, 3)).toEqual([]);
  });

  it("doesn't leave a cry for help on the computer", () => {
    const store = memory();
    const keeper = chatKeeper(chatKey("maya", "owls"), () => store, at(1));
    keeper.keep({ ...NO_CHAT, text: "I want to kill myself" });
    expect(store.all.size).toBe(0);
  });

  it("starts empty with anything else in the storage, or a browser that refuses", () => {
    const store = memory();
    for (const bad of ["nonsense", "{}", JSON.stringify({ ...chat, at: "2027-02-01T00:00:00.000Z", drafts: [{ ...chat.drafts[0], blockedBy: [{ ...chat.drafts[0]!.blockedBy[0], url: "javascript:alert(1)" }] }] })]) {
      store.setItem(chatKey("maya", "owls"), bad);
      expect(chatKeeper(chatKey("maya", "owls"), () => store, at(2)).read()).toEqual(NO_CHAT);
    }
    const refuses = chatKeeper("x", () => { throw new Error("refused"); });
    expect([refuses.read(), refuses.keep(chat)]).toEqual([NO_CHAT, false]);
    expect(() => forgetChats(() => { throw new Error("refused"); })).not.toThrow();
    expect(hasChats(() => { throw new Error("refused"); })).toBe(false);
  });
});
