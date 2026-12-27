import { expect, it } from "vitest";

import type { ChatLine } from "./interview-state";
import { chatKey, lastSeen, mergeChat, movedSeen, notPutIn, placesBetween, readChat, withSeen } from "./kept-chat";
import { seeWork } from "./work-changes";

const line = (position: number, text = "Hi"): ChatLine => ({ position, kind: "MESSAGE", text, tier: null });

it("keeps one chat for each fellow and problem", () => {
  expect(new Set([chatKey("ana", "a"), chatKey("ana", "b"), chatKey("bo", "a"), chatKey("ana", "a", true)]).size).toBe(4);
});

it("reads back what it kept, and nothing else", () => {
  const kept = [line(1), { position: 2, kind: "HINT", text: "Look again?", tier: 1 }] as ChatLine[];
  expect(readChat(JSON.stringify(kept))).toEqual(kept);
  const odd = [null, 7, {}, line(0), line(Number.NaN), line(3, ""), { ...line(7), drawn: { answer: { changes: [{ do: "drop everything" }] }, state: "open", drawing: 0 } }, line(4, "x".repeat(4_001)), { ...line(5), kind: "toString" }, { ...line(6), tier: 9 }];
  expect(readChat(JSON.stringify([...odd, line(8)]))).toEqual([line(8)]);
  for (const nothing of [null, "", "{", "{}", "null"]) expect(readChat(nothing)).toEqual([]);
});

it("puts lines from two places in order, each once", () => {
  expect(mergeChat([line(3), line(1, "old")], [line(1, "new"), line(2)])).toEqual([line(1, "new"), line(2), line(3)]);
});

const add = { do: "add_table" as const, table: "pets", columns: ["name"], to: "", label: "", from_column: "", to_column: "" };
const drawn = (position: number, state: "open" | "used" | "not-used") => ({ ...line(position), kind: "ANSWER" as const, drawn: { answer: { changes: [add], leftOut: false }, state, drawing: 0 } });

it("keeps what was drawn with the reply it's under", () => {
  const chat = [line(1), drawn(2, "used")];
  expect(readChat(JSON.stringify(chat))).toEqual(chat);
  expect(mergeChat(chat, [drawn(2, "not-used")])[1]!.drawn!.state).toBe("not-used");
});

it("keeps what was drawn on a diagram they removed", () => {
  const gone = [{ ...drawn(2, "not-used"), drawn: { ...drawn(2, "not-used").drawn, drawing: null } }];
  expect(readChat(JSON.stringify(gone))).toEqual(gone);
});

it("tells the interviewer about the last changes only when they aren't in the drawing", () => {
  expect(notPutIn([line(1), drawn(2, "open")])).toEqual([expect.stringContaining("pets")]);
  expect(notPutIn([drawn(2, "not-used"), line(3), drawn(4, "used")])).toEqual([]);
  expect(notPutIn([line(1)])).toEqual([]);
});

it("puts a message that was only drawn between the ones the platform counts", () => {
  const [first, second] = placesBetween([line(4)]);
  expect([4 < first, first < second, second < 5]).toEqual([true, true, true]);
  const [next] = placesBetween([line(4), line(first), line(second)]);
  expect(next).toBeGreaterThan(second);
});

it("keeps their work only with the last line they sent, and what changed with each", () => {
  const work = (body: string) => seeWork({ body, language: null, drafts: {}, answers: [{ title: "", explanation: "", diagram: { nodes: [], edges: [] } }] });
  const reply = (position: number): ChatLine => ({ position, kind: "ANSWER", text: "Yes.", tier: null });
  expect(lastSeen([line(1), reply(2)])).toBeNull();
  const first = mergeChat(withSeen([], [line(1), reply(2)], work("a"), []));
  expect(first).toEqual([{ ...line(1), seen: work("a") }, reply(2)]);
  const second = mergeChat(first, withSeen(first, [line(3), reply(4)], work("b"), ["Changed what they wrote"]));
  expect(second).toEqual([line(1), reply(2), { ...line(3), seen: work("b"), changed: ["Changed what they wrote"] }, reply(4)]);
  expect(readChat(JSON.stringify(second))).toEqual(second);
  expect(lastSeen(second)).toEqual(work("b"));
  expect(movedSeen(second, () => null)).toMatchObject([{ position: 3, seen: { diagrams: [{ at: null }] } }]);
  expect(readChat(JSON.stringify([{ ...line(1), seen: { words: 1 } }, { ...line(2), changed: "all of it" }]))).toEqual([]);
});
