import { expect, it } from "vitest";

import type { ChatLine } from "./interview-state";
import { chatKey, mergeChat, readChat } from "./kept-chat";

const line = (position: number, text = "Hi"): ChatLine => ({ position, kind: "MESSAGE", text, tier: null });

it("keeps one chat for each fellow and problem", () => {
  expect(new Set([chatKey("ana", "a"), chatKey("ana", "b"), chatKey("bo", "a"), chatKey("ana", "a", true)]).size).toBe(4);
});

it("reads back what it kept, and nothing else", () => {
  const kept = [line(1), { position: 2, kind: "HINT", text: "Look again?", tier: 1 }] as ChatLine[];
  expect(readChat(JSON.stringify(kept))).toEqual(kept);
  const odd = [null, 7, {}, line(0), line(1.5), line(3, ""), line(4, "x".repeat(4_001)), { ...line(5), kind: "toString" }, { ...line(6), tier: 9 }];
  expect(readChat(JSON.stringify([...odd, line(8)]))).toEqual([line(8)]);
  for (const nothing of [null, "", "{", "{}", "null"]) expect(readChat(nothing)).toEqual([]);
});

it("puts lines from two places in order, each once", () => {
  expect(mergeChat([line(3), line(1, "old")], [line(1, "new"), line(2)])).toEqual([line(1, "new"), line(2), line(3)]);
});
