import { expect, it } from "vitest";

import { drawChatKey, MAX_KEPT_MESSAGES, readDrawChats, writeDrawChats, type DrawMessage } from "./kept-draw-chat";

const message = (text = "a pets table"): DrawMessage => ({ text, state: "used", answer: { leftOut: false, changes: [{ do: "add_table", table: "pets", columns: ["id"], to: "", label: "", from_column: "", to_column: "" }] } });

it("keeps one for each account and exercise, and another for a TA who looks", () => {
  expect(new Set([drawChatKey("ana", "a", false), drawChatKey("ana", "b", false), drawChatKey("bo", "a", false), drawChatKey("ana", "a", true)]).size).toBe(4);
});

it("reads back each drawing's chat, in order", () => {
  const chats = [[message()], [], [message("a vets table"), { text: "what should I draw?", state: "open" as const, answer: { problem: "Nothing to draw." } }]];
  expect(readDrawChats(writeDrawChats(chats))).toEqual(chats);
  expect(writeDrawChats([[], []])).toBeNull();
});

it("says so when the page closed before the answer came", () => {
  expect(readDrawChats(JSON.stringify([[{ ...message(), state: "open", answer: null }]]))).toEqual([[{ text: "a pets table", state: "open", answer: { problem: expect.stringContaining("Say it again") } }]]);
});

it("leaves out what isn't a message", () => {
  const bad = [null, 3, {}, { ...message(), text: "" }, { ...message(), state: "gone" }, { ...message(), answer: {} }, { ...message(), answer: { changes: [{ do: "add_table" }] } }, { ...message(), answer: { changes: [{ do: "explode", table: "a", columns: [], to: "", label: "", from_column: "", to_column: "" }] } }];
  expect(readDrawChats(JSON.stringify([[...bad, message()], "no"]))).toEqual([[message()], []]);
  for (const stored of [null, "", "{", "{}", "3"]) expect(readDrawChats(stored)).toEqual([]);
});

it("keeps the newest ones when there are many", () => {
  const many = Array.from({ length: MAX_KEPT_MESSAGES + 5 }, (_, index) => message(`table ${index}`));
  expect(readDrawChats(writeDrawChats([many]))[0]!.at(-1)!.text).toBe(`table ${MAX_KEPT_MESSAGES + 4}`);
  expect(readDrawChats(writeDrawChats([many]))[0]).toHaveLength(MAX_KEPT_MESSAGES);
});
